import { defineAdapter, HttpError, type AdapterContext } from '../../core/adapter.ts';
import { inBounds, type Entity, type EntityKind } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { gtfsBundle, stopDirectoryNames, stripMetrobusTripCode, stripRoutePrefix, transitLabel, tripUpdates, vehiclePositions, type GtfsRoute, type GtfsTrip, type RtStop, type RtTrip, type RtVehicle } from './_gtfs.ts';
import { chargeWmata, wmataBudget, wmataCallLog } from './_wmata-budget.ts';

/**
 * Buses, trains and trams from any agency that publishes GTFS-realtime vehicle positions. A city lists its agencies in
 * city.json ("transit") and each becomes a feed, transit-<id>. Route names, colours and kinds come from the agency's
 * static GTFS, fetched once a day; without it vehicles are drawn as buses and labelled with the route id.
 *
 * `props.route` matches the keys tools/bake/shapes.py writes (route_id for rail, the short name for buses), so vehicles
 * follow their baked lines. When the agency also lists `trips`, the next three stops are attached here, on the same
 * poll, and never fetched per click. An agency with a richer API of its own deserves its own feed in the city's folder.
 */
const OCC = ['EMPTY', 'MANY_SEATS_AVAILABLE', 'FEW_SEATS_AVAILABLE', 'STANDING_ROOM_ONLY', 'CRUSHED_STANDING_ROOM_ONLY', 'FULL', 'NOT_ACCEPTING_PASSENGERS'];
/** GTFS route_type, basic and extended, to the kind of vehicle drawn. */
export function kindOf(t: number | undefined): EntityKind {
  if (t == null) return 'bus';
  if (t === 0 || t === 5 || t === 12 || (t >= 900 && t < 1000)) return 'lightrail';
  if (t === 1 || (t >= 400 && t < 500)) return 'subway';
  if (t === 2 || (t >= 100 && t < 200)) return 'commuter';
  if (t === 4 || (t >= 1000 && t < 1100)) return 'ferry';
  return 'bus';
}

/**
 * Auth for one feed. `keyEnv` is an env var name; the value is sent as `keyHeader` (default `api_key`) and never
 * leaves the server. A missing var skips the feed instead of failing the poll.
 */
export function transitHeaders(f: { keyEnv?: string; keyHeader?: string }, env: Record<string, string | undefined> = process.env): { headers?: Record<string, string>; skip?: string } {
  if (!f.keyEnv) return {};
  const key = env[f.keyEnv];
  if (!key) return { skip: `${f.keyEnv} is unset; skipping this feed` };
  return { headers: { [f.keyHeader || 'api_key']: key } };
}

export function indexTrips(trips: RtTrip[]) {
  const byTrip = new Map<string, RtTrip>(), byVehicle = new Map<string, RtTrip>();
  for (const t of trips) {
    if (t.trip) byTrip.set(t.trip, t);
    if (t.vehicle) byVehicle.set(t.vehicle, t);
  }
  return { byTrip, byVehicle };
}

/** `vehicle` prefers the vehicle id (some feeds omit the trip on the position). `trip` prefers the trip id. */
export function matchTrip(v: Pick<RtVehicle, 'id' | 'trip'>, idx: ReturnType<typeof indexTrips>, join: 'trip' | 'vehicle') {
  if (join === 'vehicle') return idx.byVehicle.get(v.id) ?? (v.trip ? idx.byTrip.get(v.trip) : undefined);
  return (v.trip ? idx.byTrip.get(v.trip) : undefined) ?? idx.byVehicle.get(v.id);
}

/** The next stops that still have a time, in schedule order, at most n. */
export function nextStops(stops: RtStop[], names: Record<string, string>, now: number, n = 3): { stop: string; min: number }[] {
  const rows = stops.filter((s) => !s.skip && s.stop && s.t != null && s.t >= now - 30_000);
  rows.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || a.t! - b.t!);
  const out: { stop: string; min: number }[] = [];
  for (const s of rows) {
    if (out.length >= n) break;
    const id = s.stop!, bare = id.replace(/^\d+_/, '');
    const name = names[id] || (bare !== id ? names[bare] : undefined);
    // A stop the schedule does not name is omitted. Showing the raw id is not a stop name.
    if (!name || name === id || name === bare) continue;
    out.push({ stop: name, min: Math.max(0, Math.round((s.t! - now) / 60000)) });
  }
  return out;
}

/** Seconds behind schedule at the vehicle's next stop (+ late, − early), when the feed states a delay. */
export function tripDelay(stops: RtStop[], now: number): number | undefined {
  const withDelay = stops.filter((s) => s.delay != null && !s.skip);
  if (!withDelay.length) return undefined;
  const upcoming = withDelay.filter((s) => s.t != null && s.t >= now - 60_000).sort((a, b) => a.t! - b.t!);
  return (upcoming[0] ?? withDelay[withDelay.length - 1]).delay;
}

/** BusPositions row used when a realtime trip id is not in the static GTFS. */
export interface BusFix { headsign?: string; direction?: string }

/** Index Bus.svc jBusPositions by VehicleID. The static trip id is a different namespace, so this is the headsign. */
export function busPositionIndex(body: unknown): Map<string, BusFix> {
  const rows = body && typeof body === 'object' && Array.isArray((body as { BusPositions?: unknown }).BusPositions)
    ? (body as { BusPositions: unknown[] }).BusPositions : [];
  const out = new Map<string, BusFix>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const id = String(r.VehicleID ?? '').trim();
    if (!id) continue;
    const head = String(r.TripHeadsign ?? '').trim();
    const direction = String(r.DirectionText ?? '').trim();
    const fix: BusFix = { headsign: head || undefined, direction: direction || undefined };
    out.set(id, fix);
    const bare = id.replace(/^\d+_/, '');
    if (bare !== id && !out.has(bare)) out.set(bare, fix);
  }
  return out;
}

/** Static headsign wins. Otherwise TripHeadsign, then DirectionText. WMATA trip codes and route numbers come off. */
export function headsignOf(staticHead: string | undefined, position: BusFix | undefined, short?: string): string | undefined {
  const fromTrip = !staticHead && position?.headsign ? transitLabel(position.headsign) : '';
  const fromDir = !staticHead && !fromTrip && position?.direction ? transitLabel(position.direction) : '';
  const head = stripRoutePrefix(stripMetrobusTripCode(staticHead || fromTrip || fromDir), short);
  return head || undefined;
}

export const BUS_POSITIONS_MIN_MS = 60_000;

export type BusPositionCache = { fetchedAt: number; signs: Map<string, BusFix> };

/** jBusPositions when static GTFS is missing a headsign, at most once a minute. */
export function busPositionPoll(
  now: number,
  missingSign: boolean,
  cache: BusPositionCache | undefined,
  fresh: Map<string, BusFix> | undefined,
): { fetch: boolean; signs: Map<string, BusFix> | undefined; cache: BusPositionCache | undefined } {
  if (!missingSign) return { fetch: false, signs: undefined, cache };
  const stale = !cache || now - cache.fetchedAt >= BUS_POSITIONS_MIN_MS;
  if (stale) {
    if (fresh) return { fetch: true, signs: fresh, cache: { fetchedAt: now, signs: fresh } };
    return { fetch: true, signs: cache?.signs, cache };
  }
  return { fetch: false, signs: cache.signs, cache };
}

function positionFor(v: Pick<RtVehicle, 'id' | 'label'>, idx: Map<string, BusFix> | undefined): BusFix | undefined {
  if (!idx) return undefined;
  return idx.get(v.id) ?? (v.label ? idx.get(v.label) : undefined) ?? idx.get(v.id.replace(/^\d+_/, ''));
}

/** The public stop directory needs its own session. The WMATA key is not sent there. */
async function loadStopNames(ctx: Pick<AdapterContext, 'json'>, url: string): Promise<Record<string, string>> {
  let body: unknown;
  if (url.startsWith('https://metropulse.wmata.com/')) {
    const init = await ctx.json('https://metropulse.wmata.com/api/session/init', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ t: Math.floor(Date.now() / 3_600_000) }), timeoutMs: 20_000,
    });
    const token = init && typeof init === 'object' && typeof (init as { token?: unknown }).token === 'string' ? (init as { token: string }).token : '';
    if (!token) return {};
    body = await ctx.json(url, { headers: { accept: 'application/json', authorization: 'Bearer ' + token, cookie: 'mp_api_session=' + token }, timeoutMs: 30_000, maxBytes: 8e6 });
  } else body = await ctx.json(url, { timeoutMs: 30_000, maxBytes: 8e6 });
  return stopDirectoryNames(body);
}

type Bundle = { at: number; routes: Record<string, GtfsRoute>; trips: Record<string, GtfsTrip>; stops: Record<string, string> };

export default (CITY.transit ?? []).map((f) => {
  const id = 'transit-' + f.id; let bag: Bundle | undefined, aliases: Record<string, string> = {}, aliasesAt = 0, posCache: BusPositionCache | undefined, skipped = false;
  const join = f.join === 'vehicle' ? 'vehicle' : 'trip';
  return defineAdapter({
    id,
    intervalMs: 15e3,
    staleAfterMs: 120e3,
    optional: f.keyEnv ? [f.keyEnv] : undefined,
    async poll(ctx) {
      const auth = transitHeaders(f);
      if (auth.skip) {
        if (!skipped) { ctx.log(auth.skip); skipped = true; }
        ctx.setEntities([]);
        return;
      }
      skipped = false;
      const headers = auth.headers, now = Date.now();
      // Vehicles and trip updates are the steady WMATA calls. Rail uses the same counter.
      if (f.vehicles.startsWith('https://api.wmata.com/')) {
        try { chargeWmata(f.trips ? 2 : 1, f.vehicles); }
        catch (e) {
          if (e instanceof HttpError && e.status === 429) ctx.log(`${wmataCallLog(wmataBudget.day)}; waiting ${Math.round((e.retryAfterMs ?? 0) / 1000)}s`);
          throw e;
        }
        if (wmataBudget.day % 120 === 0) ctx.log(wmataCallLog(wmataBudget.day));
      }
      const d = vehiclePositions(await ctx.buffer(f.vehicles, { timeoutMs: 12e3, headers }));
      let idx = indexTrips([]);
      if (f.trips) {
        try { idx = indexTrips(tripUpdates(await ctx.buffer(f.trips, { timeoutMs: 12e3, headers })).trips); }
        catch { ctx.log('trip updates unavailable'); }
      }
      if (f.gtfs && (!bag || now - bag.at > 24 * 3600e3)) {
        const r = await ctx.buffer(f.gtfs, { timeoutMs: 60e3, headers, maxBytes: 40e6 }).then(gtfsBundle).catch(() => undefined);
        bag = r ? { at: now, ...r } : { at: now - 23 * 3600e3, routes: bag?.routes ?? {}, trips: bag?.trips ?? {}, stops: bag?.stops ?? {} };
      }
      if (f.names && now - aliasesAt > 24 * 3600e3) {
        try {
          const extra = await loadStopNames(ctx, f.names);
          if (Object.keys(extra).length < 10) aliasesAt = now - 23 * 3600e3;
          else { aliases = extra; aliasesAt = now; }
        } catch { ctx.log('stop names unavailable'); aliasesAt = now - 23 * 3600e3; }
      }
      const stopNames = { ...bag?.stops, ...aliases };
      let signs: Map<string, BusFix> | undefined;
      const missingSign = !!f.positions && !!f.trips && d.vehicles.some((v) => {
        if (!v.id || !inBounds(v.lat, v.lon, 0.05)) return false;
        const age = v.t ?? d.t ?? now; if (now - age > 10 * 60e3) return false;
        const up = matchTrip(v, idx, join), tripId = v.trip || up?.trip;
        return !!tripId && !bag?.trips[tripId]?.headsign;
      });
      if (f.positions) {
        const plan = busPositionPoll(now, missingSign, posCache, undefined);
        if (plan.fetch && missingSign) {
          let fresh: Map<string, BusFix> | undefined;
          try { fresh = busPositionIndex(await ctx.json(f.positions, { timeoutMs: 12e3, headers })); }
          catch { ctx.log('bus positions unavailable'); }
          const done = busPositionPoll(now, missingSign, posCache, fresh);
          signs = done.signs; posCache = done.cache;
        } else if (missingSign) signs = plan.signs;
      }
      const out: Entity[] = [];
      for (const v of d.vehicles) {
        if (!v.id || !inBounds(v.lat, v.lon, 0.05)) continue;
        const t = v.t ?? d.t ?? now; if (now - t > 10 * 60e3) continue;
        const up = f.trips ? matchTrip(v, idx, join) : undefined;
        const tripId = v.trip || up?.trip, trip = tripId ? bag?.trips[tripId] : undefined;
        const routeId = v.route || up?.route || trip?.route, r = routeId ? bag?.routes[routeId] : undefined;
        const kind = kindOf(r?.type), rail = kind !== 'bus', short = r?.short ?? v.route ?? '', name = r?.name || short;
        const props: Record<string, unknown> = {
          route: rail ? v.route || routeId : short || v.route, routeName: name || undefined, agency: f.name, vehicle: v.label ?? v.id, color: r?.color, trip: tripId,
          occupancy: v.occupancy == null ? undefined : OCC[v.occupancy]?.toLowerCase().replace(/_/g, ' '), url: f.url,
        };
        // Headsign and the next stops only when this feed publishes trip updates, so a city that lists vehicles alone is unchanged.
        if (f.trips) {
          const nxt = up ? nextStops(up.stops, stopNames, now) : [];
          if (nxt.length) props.next = nxt;
          if (up) { const dl = tripDelay(up.stops, now); if (dl != null) props.delay = dl; }
          const head = headsignOf(trip?.headsign, positionFor(v, signs), r?.short || short);
          props.headsign = head || (up || v.trip ? undefined : 'Out of service / no trip');
          const dir = up?.dir ?? trip?.dir; if (dir != null) props.dir = dir;
        }
        out.push({
          id: `${id}:${v.id}`, kind, source: id, basis: 'observed', label: rail ? name || f.name : short ? `${short}` : f.name,
          lat: v.lat, lon: v.lon, heading: v.bearing, speed: v.speed, t, expires: now + 90e3, props,
        });
      }
      ctx.setEntities(out);
    },
  });
});
