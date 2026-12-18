import { defineAdapter, plain, ts } from '../../core/adapter.ts';
import type { CityEvent, EventKind } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

/** The states this city watches (city.json "areas"). Without them the feed stays empty. */
const STATES = CITY.areas?.states ?? [];
const sentence = (s: string) => { const t = plain(s, 120); return t && t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t; };
/** Non-weather civil alerts (AMBER, evacuation, hazmat…) are carried by nws-civil-alerts; this feed is the weather side. */
const CIVIL = /child abduction|blue alert|civil|evacuat|hazardous material|law enforcement|local area emergency|911|nuclear|radiolog|shelter|fire warning|missing|endangered|silver alert|public safety/i;
const sev = (s: string): 0 | 1 | 2 | 3 => (s === 'Extreme' || s === 'Severe' ? 3 : s === 'Moderate' ? 2 : 1);

/** NWS watches, warnings and advisories for weather, flooding and marine hazards, as live events. */
export default defineAdapter({
  id: 'nws-weather-alerts',
  intervalMs: 120e3,
  async poll(ctx) {
    if (!STATES.length) return ctx.setEvents([]);
    const d = await ctx.json<any>(`https://api.weather.gov/alerts/active?area=${STATES.join(',')}`, { headers: { accept: 'application/geo+json' } });
    const out: CityEvent[] = [];
    for (const f of d.features ?? []) {
      const p = f?.properties; if (!p || p.status !== 'Actual' || CIVIL.test(p.event)) continue;
      const kind: EventKind = /flood/i.test(p.event) ? 'flood' : 'weather-alert';
      out.push({
        id: 'nws-weather-alerts:' + p.id, kind, source: 'nws-weather-alerts', title: sentence(p.event),
        detail: plain(p.headline || p.areaDesc, 200) || undefined, place: plain(p.areaDesc, 80),
        t: ts(p.sent)!, start: ts(p.onset ?? p.effective), end: ts(p.ends ?? p.expires), expires: ts(p.expires),
        severity: sev(p.severity), basis: 'observed', url: 'https://api.weather.gov/alerts/' + p.id, props: {},
      });
    }
    ctx.setEvents(out);
  },
});
