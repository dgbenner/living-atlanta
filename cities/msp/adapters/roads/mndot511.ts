// Minnesota 511 (MnDOT), via the public CARS feed — no key, no account. One statewide events call gives
// incidents (crashes, closures, road work, obstructions, restrictions) and winter road conditions. Incidents
// become map events on the "511" layer (icons by type, a card on click, crashes/closures into the ticker);
// mdss / pavement conditions become colour-coded road segments (snow/slush/ice). Everything is filtered to the
// metro bounds, since the feed covers the whole state. Terms: public-domain CARS data; attribute MnDOT 511.
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity, type EventKind } from '../../../../shared/model.ts';

type P = [number, number]; // [lat, lon]
const EVENTS_URL = 'https://mn.carsprogram.org/carsapi_v1/api/events';
const HOUR = 3600e3;

const thin = (p: P[], max = 50): P[] => { const step = p.length > max ? Math.ceil(p.length / max) : 1; return p.filter((_, i) => i % step === 0 || i === p.length - 1).map(([a, b]): P => [+a.toFixed(5), +b.toFixed(5)]); };
const middle = (p: P[]): P => p[Math.floor(p.length / 2)];
const cap = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
const epoch = (x: any): number | undefined => (x && typeof x.time === 'number' ? x.time : undefined);
/** GeoJSON [lon,lat] geometry -> [lat,lon] path */
const toPath = (g: any): P[] => {
  if (!g) return [];
  if (g.type === 'Point') { const [lo, la] = g.coordinates ?? []; return typeof la === 'number' ? [[la, lo]] : []; }
  if (g.type === 'LineString') return (g.coordinates ?? []).filter((c: any) => Array.isArray(c)).map(([lo, la]: number[]): P => [la, lo]);
  if (g.type === 'MultiLineString') return (g.coordinates ?? []).flat().filter((c: any) => Array.isArray(c)).map(([lo, la]: number[]): P => [la, lo]);
  return [];
};

// incident category -> event kind (all carried on the "511" layer, which matches source /^mndot511:/)
const KIND: Record<string, EventKind> = { incident: 'crash', closure: 'road-closure', roadwork: 'construction', obstruction: 'traffic', restriction: 'traffic' };
const sevOf = (cat: string): 0 | 1 | 2 => (cat === 'closure' ? 2 : cat === 'incident' || cat === 'obstruction' ? 1 : 0);
/** winter surface condition -> colour, or null to skip (clear / wet / dry / normal) */
const condColor = (code: string): string | null => {
  const c = code.toLowerCase();
  if (/ice|icy|frost/.test(c)) return '#46e0ff';          // vivid cyan — most hazardous
  if (/compacted snow/.test(c)) return '#a9d4ff';
  if (/snow/.test(c)) return '#73c2ff';                    // saturated sky blue
  if (/slush/.test(c)) return '#9aa6d8';                   // blue-violet
  if (/normal|clear|wet|dry|bare/.test(c)) return null;    // not coloured
  return '#8fb8f0';
};

export default defineAdapter({
  id: 'mndot511',
  intervalMs: 90e3,
  async poll(ctx) {
    const d: any = await ctx.json(EVENTS_URL, { maxBytes: 12e6, timeoutMs: 40e3 });
    const rows: any[] = Array.isArray(d) ? d : [];
    const now = Date.now(), events: CityEvent[] = [], segs: Entity[] = [];
    for (const e of rows) {
      const h = e.headline || {}, cat = String(h.category || ''), code = String(h.code || ''), id = String(e['event-id'] || '');
      const path = toPath(e.geometry); if (!path.length || !id) continue;
      const [lat, lon] = middle(path); if (!inBounds(lat, lon)) continue;
      const t = epoch(e['update-time']) ?? now;
      const feedEnd = epoch(e['update-expiry-time']); // often a far-future placeholder, so only trusted for display when near
      const desc = plain(String(e.description || ''), 180).replace(/(\s\d+\.)+\s*$/, '').trim();
      if (cat === 'mdss-conditions' || cat === 'pavement-condition') {
        const col = condColor(code); if (!col) continue;
        const pathT = thin(path), c = middle(pathT);
        segs.push({ id: 'mndot511-cond:' + id, kind: 'roadsegment', source: 'mndot511-cond:' + cat, basis: 'observed', label: cap(code), lat: c[0], lon: c[1], t, expires: now + 2 * HOUR, props: { path: pathT, ratio: 0, condColor: col, status: cap(code), note: desc, attribution: 'MnDOT 511' } });
      } else {
        const kind = KIND[cat]; if (!kind) continue;
        const county = (e.counties || [])[0];
        events.push({ id: 'mndot511:' + id, kind, source: 'mndot511:' + cat, basis: 'observed', title: desc || cap(code), detail: desc || undefined, lat, lon, place: county ? county + ' County' : undefined, t, start: t, end: feedEnd && feedEnd < now + 7 * 24 * HOUR ? feedEnd : undefined, severity: sevOf(cat), expires: now + 2 * HOUR, props: { path: path.length > 1 ? thin(path) : undefined, category: cat, code, attribution: 'MnDOT 511', url: 'https://511mn.org/' } });
      }
    }
    ctx.setEvents(events.sort((a, b) => b.severity - a.severity).slice(0, 300));
    ctx.setEntities(segs.slice(0, 600));
  },
});
