// Shared MARTA geometry and timing, built once from the static GTFS zip and cached in memory.
// Used by marta-rail.ts (live heavy rail, placed from GetRealtimeArrivals) and marta-streetcar.ts
// (the Atlanta Streetcar, animated from the timetable). Nothing here is written to disk.
import { csv, distM, bearing, localDate, localOffsetMs, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { unzip, gtfsShapes, gtfsStopCoords } from '../../../../server/src/adapters/transit/_gtfs.ts';
import type { EntityKind } from '../../../../shared/model.ts';

export const GTFS_URL = 'https://www.itsmarta.com/google_transit_feed/google_transit.zip';
/** MARTA heavy-rail lines, by GTFS route_short_name. */
export const RAIL_LINES = ['RED', 'GOLD', 'GREEN', 'BLUE'] as const;
export const STREETCAR = 'ATLSC';

export type Compass = 'N' | 'S' | 'E' | 'W';
export interface RailLine {
  routeId: string; short: string; color: string; dir: number; compass: Compass;
  poly: [number, number][]; cum: number[]; length: number; speed: number; // metres, m/s
  stations: { id: string; name: string; dist: number }[]; // ordered in travel direction
  byName: Map<string, number>; // normalised station name -> distance along the line
}
export interface SchedTrip {
  tripId: string; routeId: string; short: string; color: string; kind: EntityKind; service: string; headsign?: string;
  poly: [number, number][]; cum: number[]; stops: { dist: number; dep: number }[]; // dep: seconds after midnight
}
export interface Geo {
  rail: Map<string, RailLine>;      // key `${short}|${compass}`
  railList: RailLine[];
  streetcar: SchedTrip[];           // Atlanta Streetcar, always animated from the timetable
  railSched: SchedTrip[];           // every heavy-rail trip, used as the fallback when the live feed is down
  services: { cal: Record<string, { days: boolean[]; start: string; end: string }>; exc: Record<string, Record<string, number>> };
}

// ---- geometry helpers ----
export function cumulative(poly: [number, number][]): number[] {
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + distM(poly[i - 1][0], poly[i - 1][1], poly[i][0], poly[i][1]));
  return cum;
}
/** Distance along the polyline of the point on it nearest to (lat, lon). */
export function projectDist(poly: [number, number][], cum: number[], lat: number, lon: number): number {
  let best = Infinity, bestD = 0;
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110574;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1], b = poly[i];
    const ax = (lon - a[1]) * kx, ay = (lat - a[0]) * ky, bx = (b[1] - a[1]) * kx, by = (b[0] - a[0]) * ky;
    const l = bx * bx + by * by, t = l ? Math.max(0, Math.min(1, (ax * bx + ay * by) / l)) : 0;
    const dx = ax - t * bx, dy = ay - t * by, d2 = dx * dx + dy * dy;
    if (d2 < best) { best = d2; bestD = cum[i - 1] + t * (cum[i] - cum[i - 1]); }
  }
  return bestD;
}
/** Interpolated point and heading at distance d (clamped to the line). */
export function at(poly: [number, number][], cum: number[], d: number): { lat: number; lon: number; heading: number } {
  const total = cum[cum.length - 1];
  d = Math.max(0, Math.min(total, d));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const seg = cum[i] - cum[i - 1], f = seg > 0 ? (d - cum[i - 1]) / seg : 0, a = poly[i - 1], b = poly[i];
  return { lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, heading: bearing(a[0], a[1], b[0], b[1]) };
}
export function normStation(name: string): string {
  return name.toUpperCase().replace(/\bSTATION\b/g, '').replace(/[^A-Z0-9]/g, '');
}
function classify(aLat: number, aLon: number, bLat: number, bLon: number): Compass {
  const b = bearing(aLat, aLon, bLat, bLon);
  return b >= 315 || b < 45 ? 'N' : b < 135 ? 'E' : b < 225 ? 'S' : 'W';
}

// ---- service calendar (which service_ids run on a given YYYYMMDD) ----
export function activeServices(geo: Geo, yyyymmdd: string): Set<string> {
  const out = new Set<string>();
  const dow = new Date(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8)).getDay(); // 0=Sun
  const idx = dow === 0 ? 6 : dow - 1; // GTFS order Mon..Sun
  for (const [sid, c] of Object.entries(geo.services.cal))
    if (c.days[idx] && yyyymmdd >= c.start && yyyymmdd <= c.end) out.add(sid);
  for (const [sid, ex] of Object.entries(geo.services.exc)) {
    const t = ex[yyyymmdd];
    if (t === 1) out.add(sid); else if (t === 2) out.delete(sid);
  }
  return out;
}
/** Seconds after local midnight right now in the city. */
export function cityNowSeconds(now = Date.now()): number {
  const d = new Date(now + localOffsetMs(now));
  return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
}
export function cityDateCompact(now = Date.now()): string {
  return localDate(now).replace(/-/g, '');
}

/** Tolerance (seconds) before a trip's first stop / after its last, during which it is still "running". */
export const SCHED_LAYOVER_S = 90;
/** Timetable placement: every scheduled trip running right now, interpolated along its shape between stops. */
export function scheduledNow(trips: SchedTrip[], running: Set<string>, secs: number): { trip: SchedTrip; lat: number; lon: number; heading: number; speed: number }[] {
  const out: { trip: SchedTrip; lat: number; lon: number; heading: number; speed: number }[] = [];
  for (const trip of trips) {
    if (!running.has(trip.service)) continue;
    const first = trip.stops[0], last = trip.stops[trip.stops.length - 1];
    if (secs < first.dep - SCHED_LAYOVER_S || secs > last.dep + SCHED_LAYOVER_S) continue;
    let i = 1; while (i < trip.stops.length - 1 && trip.stops[i].dep < secs) i++;
    const a = trip.stops[i - 1], b = trip.stops[i];
    const f = b.dep > a.dep ? Math.max(0, Math.min(1, (secs - a.dep) / (b.dep - a.dep))) : 0;
    const p = at(trip.poly, trip.cum, a.dist + (b.dist - a.dist) * f);
    const span = last.dep - first.dep, speed = span > 0 ? trip.cum[trip.cum.length - 1] / span : 8;
    out.push({ trip, lat: p.lat, lon: p.lon, heading: p.heading, speed });
  }
  return out;
}

// ---- build (cached) ----
let CACHE: { t: number; geo: Geo } | null = null;
const TTL = 12 * 3600e3;

interface StopTime { stop: string; seq: number; arr?: number; dep?: number }
/** stop_times.txt filtered to the wanted trip_ids — avoids building rows for the ~1.8M bus stop-times we don't use. */
function stopTimesFor(text: string, wanted: Set<string>): Record<string, StopTime[]> {
  const hms = (s: string) => { const m = /^(\d+):(\d+):(\d+)$/.exec((s || '').trim()); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : undefined; };
  const lines = text.split('\n');
  const head = (lines[0] ?? '').replace(/\r$/, '').split(',');
  const iTrip = head.indexOf('trip_id'), iStop = head.indexOf('stop_id'), iSeq = head.indexOf('stop_sequence'), iArr = head.indexOf('arrival_time'), iDep = head.indexOf('departure_time');
  const out: Record<string, StopTime[]> = {};
  if (iTrip < 0 || iStop < 0) return out;
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i]; if (!ln) continue;
    if (iTrip === 0) { const j = ln.indexOf(','); if (j < 0 || !wanted.has(ln.slice(0, j))) continue; } // fast reject before splitting
    const c = ln.replace(/\r$/, '').split(',');
    const trip = c[iTrip]; if (!trip || !wanted.has(trip)) continue;
    (out[trip] ??= []).push({ stop: c[iStop], seq: parseInt(c[iSeq], 10) || 0, arr: hms(c[iArr]), dep: hms(c[iDep]) });
  }
  for (const a of Object.values(out)) a.sort((x, y) => x.seq - y.seq);
  return out;
}

export async function loadMarta(ctx: AdapterContext): Promise<Geo> {
  if (CACHE && Date.now() - CACHE.t < TTL) return CACHE.geo;
  // stop_times.txt is ~140 MB for the whole system; raise the inflate cap, then keep only rail + streetcar rows.
  const zip = await ctx.buffer(GTFS_URL, { maxBytes: 60e6, timeoutMs: 60000 });
  const f = unzip(zip, ['routes.txt', 'trips.txt', 'stop_times.txt', 'stops.txt', 'shapes.txt', 'calendar.txt', 'calendar_dates.txt'], 220e6);
  const routes: Record<string, { short: string; color: string; type: number }> = {};
  for (const r of csv(f['routes.txt'] ?? '')) routes[r.route_id] = { short: (r.route_short_name || r.route_long_name || '').toUpperCase(), color: /^[0-9a-f]{6}$/i.test(r.route_color) ? '#' + r.route_color : '#666', type: +r.route_type };
  const trips = csv(f['trips.txt'] ?? '').map((t) => ({ id: t.trip_id, route: t.route_id, shape: t.shape_id, dir: +t.direction_id || 0, service: t.service_id, headsign: t.trip_headsign }));
  const railRouteIds = new Set(Object.keys(routes).filter((id) => (RAIL_LINES as readonly string[]).includes(routes[id].short) && routes[id].type === 1));
  const scRouteIds = new Set(Object.keys(routes).filter((id) => routes[id].short === STREETCAR));
  const wanted = new Set(trips.filter((t) => railRouteIds.has(t.route) || scRouteIds.has(t.route)).map((t) => t.id));
  const stopTimes = stopTimesFor(f['stop_times.txt'] ?? '', wanted);
  const stops = gtfsStopCoords(f['stops.txt'] ?? '');
  const shapes = gtfsShapes(f['shapes.txt'] ?? '');

  // rail: canonical (longest) trip per route+direction
  const rail = new Map<string, RailLine>(), railList: RailLine[] = [];
  for (const line of RAIL_LINES) {
    const routeIds = Object.keys(routes).filter((id) => routes[id].short === line && routes[id].type === 1);
    for (const dir of [0, 1]) {
      const cands = trips.filter((t) => routeIds.includes(t.route) && t.dir === dir && shapes[t.shape] && stopTimes[t.id]);
      if (!cands.length) continue;
      const trip = cands.reduce((m, t) => ((stopTimes[t.id]?.length ?? 0) > (stopTimes[m.id]?.length ?? 0) ? t : m));
      let poly = shapes[trip.shape]; let cum = cumulative(poly);
      const sts = stopTimes[trip.id].filter((s) => stops[s.stop]);
      if (sts.length < 2) continue;
      let dists = sts.map((s) => projectDist(poly, cum, stops[s.stop].lat, stops[s.stop].lon));
      if (dists[0] > dists[dists.length - 1]) { poly = [...poly].reverse(); cum = cumulative(poly); dists = sts.map((s) => projectDist(poly, cum, stops[s.stop].lat, stops[s.stop].lon)); }
      const stations = sts.map((s, i) => ({ id: s.stop, name: stops[s.stop].name, dist: dists[i] })).sort((a, b) => a.dist - b.dist);
      const first = stations[0], last = stations[stations.length - 1];
      const fl = stops[sts[0].stop], ll = stops[sts[sts.length - 1].stop];
      const span = (sts[sts.length - 1].dep ?? sts[sts.length - 1].arr ?? 0) - (sts[0].dep ?? sts[0].arr ?? 0);
      const length = cum[cum.length - 1];
      const rl: RailLine = {
        routeId: trip.route, short: line, color: routes[trip.route].color, dir, compass: classify(fl.lat, fl.lon, ll.lat, ll.lon),
        poly, cum, length, speed: span > 0 ? length / span : 15, stations,
        byName: new Map(stations.map((s) => [normStation(s.name), s.dist])),
      };
      void first; void last;
      rail.set(`${line}|${rl.compass}`, rl); railList.push(rl);
    }
  }

  // scheduled runs: the streetcar (always) and every heavy-rail trip (the rail fallback). cum is memoised per shape.
  const cumCache = new Map<string, number[]>();
  const cumOf = (shape: string, poly: [number, number][]) => { let c = cumCache.get(shape); if (!c) { c = cumulative(poly); cumCache.set(shape, c); } return c; };
  const buildSched = (t: typeof trips[number], short: string, kind: EntityKind): SchedTrip | null => {
    const poly = shapes[t.shape], st = stopTimes[t.id]; if (!poly || !st) return null;
    const cum = cumOf(t.shape, poly);
    const stopsArr = st.filter((s) => stops[s.stop] && s.dep != null).map((s) => ({ dist: projectDist(poly, cum, stops[s.stop].lat, stops[s.stop].lon), dep: s.dep! }));
    if (stopsArr.length < 2) return null;
    return { tripId: t.id, routeId: t.route, short, kind, color: routes[t.route].color, service: t.service, headsign: t.headsign, poly, cum, stops: stopsArr };
  };
  const streetcar: SchedTrip[] = [], railSched: SchedTrip[] = [];
  for (const t of trips) {
    if (scRouteIds.has(t.route)) { const s = buildSched(t, STREETCAR, 'lightrail'); if (s) streetcar.push(s); }
    else if (railRouteIds.has(t.route)) { const s = buildSched(t, routes[t.route].short, 'subway'); if (s) railSched.push(s); }
  }

  // calendar
  const cal: Geo['services']['cal'] = {};
  for (const r of csv(f['calendar.txt'] ?? '')) cal[r.service_id] = { days: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => r[d] === '1'), start: r.start_date, end: r.end_date };
  const exc: Geo['services']['exc'] = {};
  for (const r of csv(f['calendar_dates.txt'] ?? '')) (exc[r.service_id] ??= {})[r.date] = +r.exception_type;

  const geo: Geo = { rail, railList, streetcar, railSched, services: { cal, exc } };
  CACHE = { t: Date.now(), geo };
  return geo;
}
