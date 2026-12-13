// The Atlanta Streetcar (ATLSC). MARTA's realtime train API is heavy-rail only, so the streetcar has no live
// positions. It is animated from the static timetable instead: each trip that is scheduled to be running now is
// placed along its shape between its scheduled stops. Marked basis 'scheduled' so the UI shows it is a published
// plan, not a confirmed live vehicle. No API key needed.
import { defineAdapter, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { transitLabel } from '../../../../server/src/adapters/transit/_gtfs.ts';
import type { Entity } from '../../../../shared/model.ts';
import { activeServices, at, cityDateCompact, cityNowSeconds, loadMarta } from './_marta.ts';

const LAYOVER_S = 90; // tolerance before first / after last scheduled stop

export default defineAdapter({
  id: 'transit-marta-streetcar',
  intervalMs: 15_000,
  async poll(ctx: AdapterContext) {
    const geo = await loadMarta(ctx);
    const now = Date.now(), secs = cityNowSeconds(now), today = cityDateCompact(now);
    const running = activeServices(geo, today);
    const out: Entity[] = [];

    for (const trip of geo.streetcar) {
      if (!running.has(trip.service)) continue;
      const first = trip.stops[0], last = trip.stops[trip.stops.length - 1];
      if (secs < first.dep - LAYOVER_S || secs > last.dep + LAYOVER_S) continue;

      // position = interpolate along the shape between the two scheduled stops bracketing now
      let i = 1; while (i < trip.stops.length - 1 && trip.stops[i].dep < secs) i++;
      const a = trip.stops[i - 1], b = trip.stops[i];
      const f = b.dep > a.dep ? Math.max(0, Math.min(1, (secs - a.dep) / (b.dep - a.dep))) : 0;
      const dist = a.dist + (b.dist - a.dist) * f;
      const p = at(trip.poly, trip.cum, dist);
      const span = last.dep - first.dep, speed = span > 0 ? trip.cum[trip.cum.length - 1] / span : 8;

      out.push({
        id: 'transit-marta-streetcar:' + trip.tripId, kind: 'lightrail', source: 'transit-marta-streetcar', basis: 'scheduled',
        label: 'Atlanta Streetcar', lat: p.lat, lon: p.lon, heading: p.heading, speed, t: now, expires: now + 60e3,
        props: { route: 'ATLSC', color: trip.color, line: 'Streetcar', to: trip.headsign ? transitLabel(trip.headsign) : undefined, vehicle: trip.tripId, status: 'Scheduled', scheduled: true },
      });
    }
    ctx.setEntities(out);
  },
});
