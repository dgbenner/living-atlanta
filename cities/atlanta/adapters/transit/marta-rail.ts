// MARTA heavy rail (Red/Gold/Green/Blue). GetRealtimeArrivals gives per-station arrival countdowns, not
// positions, so each train is reconstructed: placed behind the station it is approaching, then played back
// on a deliberate delay with interpolation between known points (never extrapolated — undershoot, not over).
// If a train's data drops out it is held at the last station it reached until data returns or it expires.
// Dormant and silent until MARTA_API_KEY is both present and valid.
import { defineAdapter, HttpError, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { transitLabel } from '../../../../server/src/adapters/transit/_gtfs.ts';
import type { Entity } from '../../../../shared/model.ts';
import { at, loadMarta, normStation, type Geo, type RailLine } from './_marta.ts';

/** Render trains this far behind real time (ms). Tunable: raise for smoother/safer, lower for less lag. */
const PLAYBACK_DELAY_MS = 90_000;
/** Hold a train with no fresh data this long before dropping it (ms). */
const HOLD_EXPIRY_MS = 300_000;
// MARTA rail realtime, per MARTA's developer page (note the :18096 port and the /traindata path).
const RAIL_URL = 'https://developerservices.itsmarta.com:18096/itsmarta/railrealtimearrivals/traindata';
// Fallback if the endpoint above moves again:
// const RAIL_URL = 'https://developerservices.itsmarta.com/RealtimeTrain/RestServiceNextTrain/GetRealtimeArrivals';

interface Sample { t: number; dist: number; key: string; dest?: string; status?: string }
const buf = new Map<string, Sample[]>(); // trainId -> position samples over time

const isPlaceholder = (k: string) => /^[x-]+$/i.test(k.trim());
const field = (r: Record<string, unknown>, ...names: string[]) => {
  for (const n of names) for (const k of Object.keys(r)) if (k.toLowerCase() === n.toLowerCase() && r[k] != null && r[k] !== '') return String(r[k]);
  return undefined;
};
function waitSeconds(r: Record<string, unknown>): number {
  const s = field(r, 'WAITING_SECONDS'); if (s != null && Number.isFinite(+s)) return Math.max(0, +s);
  const w = (field(r, 'WAITING_TIME') ?? '').toLowerCase();
  if (/arriv|board|due/.test(w)) return 0;
  const m = /(\d+)\s*min/.exec(w); return m ? +m[1] * 60 : 0;
}
const prevStationDist = (rl: RailLine, d: number) => rl.stations.reduce((p, s) => (s.dist < d && s.dist > p ? s.dist : p), 0);
const lastStationDist = (rl: RailLine, d: number) => rl.stations.reduce((p, s) => (s.dist <= d && s.dist > p ? s.dist : p), rl.stations[0]?.dist ?? 0);

export default defineAdapter({
  id: 'transit-marta-rail',
  intervalMs: 15_000,
  optional: ['MARTA_API_KEY'],
  staleAfterMs: 6 * 60e3,
  async poll(ctx: AdapterContext) {
    const key = ctx.secret('MARTA_API_KEY');
    if (!key || isPlaceholder(key)) { ctx.setEntities([]); return; } // no usable key yet — stay quiet

    const geo = await loadMarta(ctx);
    const now = Date.now();

    // 1. fetch arrivals; an invalid/not-yet-active key answers with an auth error — treat as quiet, not a fault
    let records: Record<string, unknown>[] | null = null;
    try {
      const d = await ctx.json<any>(`${RAIL_URL}?apiKey=${encodeURIComponent(key)}`, { timeoutMs: 15000 });
      records = Array.isArray(d) ? d : (d?.RealtimeArrivals ?? d?.records ?? d?.data ?? []);
    } catch (e) {
      if (e instanceof HttpError && [400, 401, 403].includes(e.status)) { ctx.log(`MARTA key not active yet (HTTP ${e.status}); staying quiet`); records = []; }
      else throw e; // network/5xx: let the scheduler back off
    }

    // 2. fold records into one leading (nearest) record per train, then into the position buffer
    if (records && records.length) {
      const lead = new Map<string, { rl: RailLine; nd: number; wait: number; dest?: string; status?: string }>();
      for (const r of records) {
        const trainId = field(r, 'TRAIN_ID', 'TRAIN'); const line = (field(r, 'LINE') ?? '').toUpperCase();
        const dir = (field(r, 'DIRECTION') ?? '').toUpperCase().charAt(0); const station = field(r, 'STATION');
        if (!trainId || !line || !dir || !station) continue;
        const rl = geo.rail.get(`${line}|${dir}`); if (!rl) continue;
        const nd = rl.byName.get(normStation(station)); if (nd == null) continue;
        const wait = waitSeconds(r), cur = lead.get(trainId);
        if (!cur || wait < cur.wait) lead.set(trainId, { rl, nd, wait, dest: field(r, 'DESTINATION'), status: field(r, 'WAITING_TIME') });
      }
      for (const [trainId, l] of lead) {
        const dist = Math.max(prevStationDist(l.rl, l.nd), Math.min(l.nd, l.nd - l.rl.speed * l.wait));
        const arr = buf.get(trainId) ?? []; const key2 = `${l.rl.short}|${l.rl.compass}`;
        if (!arr.length || arr[arr.length - 1].t < now - 1000) arr.push({ t: now, dist, key: key2, dest: l.dest, status: l.status });
        buf.set(trainId, arr);
      }
    }

    // 3. render every buffered train at (now - delay): interpolate between known points, or hold at last station
    const out: Entity[] = [], r = now - PLAYBACK_DELAY_MS;
    for (const [trainId, s] of buf) {
      const last = s[s.length - 1];
      if (now - last.t > HOLD_EXPIRY_MS) { buf.delete(trainId); continue; }
      while (s.length > 2 && s[1].t <= r) s.shift();
      if (r <= s[0].t) continue; // younger than the delay: not shown yet (not "vanished")

      let rl = lineOf(geo, last.key), dist: number, status = last.status, dest = last.dest, holding = false;
      if (r >= last.t) { rl = lineOf(geo, last.key); dist = lastStationDist(rl, last.dist); status = 'Holding'; dest = last.dest; holding = true; }
      else {
        let i = 1; while (i < s.length - 1 && s[i].t < r) i++;
        const a = s[i - 1], b = s[i], f = b.t > a.t ? (r - a.t) / (b.t - a.t) : 0;
        rl = lineOf(geo, b.key); dist = a.dist + (b.dist - a.dist) * f; dest = b.dest; status = b.status;
      }
      if (!rl) continue;
      const p = at(rl.poly, rl.cum, dist);
      out.push({
        id: 'transit-marta-rail:' + trainId, kind: 'subway', source: 'transit-marta-rail', basis: 'estimated',
        label: `${rl.short} Line${dest ? ' to ' + transitLabel(dest) : ''}`,
        lat: p.lat, lon: p.lon, heading: p.heading, speed: holding ? 0 : rl.speed, t: r, expires: now + 2 * 60e3,
        props: { route: rl.short, color: rl.color, line: rl.short, to: dest ? transitLabel(dest) : undefined, dir: rl.compass, vehicle: trainId, status: status || undefined, delayed: PLAYBACK_DELAY_MS / 1000 },
      });
    }
    ctx.setEntities(out);
  },
});

function lineOf(geo: Geo, key: string): RailLine {
  return geo.rail.get(key) ?? geo.railList[0];
}
