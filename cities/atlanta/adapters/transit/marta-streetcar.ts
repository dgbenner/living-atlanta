// The Atlanta Streetcar (ATLSC). MARTA publishes no realtime streetcar positions, so it is always animated from
// the static timetable: each trip scheduled to be running now is placed along its shape between its scheduled
// stops. Marked basis 'scheduled' so the UI shows it is a published plan, not a confirmed live vehicle. No key.
import { defineAdapter, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { transitLabel } from '../../../../server/src/adapters/transit/_gtfs.ts';
import type { Entity } from '../../../../shared/model.ts';
import { activeServices, cityDateCompact, cityNowSeconds, loadMarta, scheduledNow } from './_marta.ts';

export default defineAdapter({
  id: 'transit-marta-streetcar',
  intervalMs: 15_000,
  async poll(ctx: AdapterContext) {
    const geo = await loadMarta(ctx);
    const now = Date.now(), secs = cityNowSeconds(now), running = activeServices(geo, cityDateCompact(now));
    const out: Entity[] = scheduledNow(geo.streetcar, running, secs).map((v) => ({
      id: 'transit-marta-streetcar:' + v.trip.tripId, kind: 'lightrail', source: 'transit-marta-streetcar', basis: 'scheduled',
      label: 'Atlanta Streetcar', lat: v.lat, lon: v.lon, heading: v.heading, speed: v.speed, t: now, expires: now + 60e3,
      props: { route: 'ATLSC', color: v.trip.color, line: 'Streetcar', to: v.trip.headsign ? transitLabel(v.trip.headsign) : undefined, vehicle: v.trip.tripId, status: 'Scheduled', scheduled: true },
    }));
    ctx.setEntities(out);
  },
});
