import { CITY } from '../../../shared/city.ts';
import type { CityEvent, Entity, EntityKind, EventKind } from '../../../shared/model.ts';

/** What can be switched on and off. Anything not listed here still exists in search and the feed. */
export interface Layer { id: string; name: string; group: string; on: boolean; /** a baked overlay this layer shows, see overlays.ts */ overlay?: string; kinds?: EntityKind[]; events?: EventKind[]; icon: string; color: string; /** hide glyphs beyond this metres/pixel */ far: number; note?: string; sources?: RegExp; notSources?: RegExp }
export const LAYERS: Layer[] = [
  { id: 'rail', name: 'Trains', group: 'Transportation', on: true, kinds: ['subway', 'lightrail'], icon: 'train', color: '#c9574d', far: 99 },
  { id: 'commuter', name: 'Commuter Rail', group: 'Transportation', on: true, kinds: ['commuter', 'amtrak'], icon: 'train', color: '#80276C', far: 99 },
  { id: 'bus', name: 'Buses', group: 'Transportation', on: true, kinds: ['bus', 'silverline', 'shuttle'], icon: 'bus', color: '#e0a526', far: 99 },
  { id: 'air', name: 'Aircraft', group: 'Transportation', on: true, kinds: ['aircraft', 'helicopter'], icon: 'plane', color: '#7d9db5', far: 99 },
  { id: 'sea', name: 'Boats', group: 'Transportation', on: true, kinds: ['ferry', 'vessel'], icon: 'boat', color: '#2f86a6', far: 99 },
  // Off for now: purely simulated cars with no data behind them. Turn back on (on: true) once real road data
  // (observed road speeds via a TomTom/HERE key, or a positions feed) is wired, so the ambient traffic means something.
  { id: 'traffic', name: 'Ambient Traffic', group: 'Transportation', on: false, icon: 'car', color: '#8d8a86', far: 99, note: 'simulated' },
  { id: 'stations', name: 'Stations', group: 'Transportation', on: true, kinds: ['station'], icon: 'T', color: '#3a3f45', far: 5.5 },
  { id: 'transitalerts', name: 'Transit Alerts', group: 'Transportation', on: true, events: ['transit-alert', 'elevator-outage'], icon: 'alert', color: '#d98a2b', far: 4 },
  { id: 'groundwater', name: 'Groundwater Wells', group: 'Infrastructure', on: false, kinds: ['gauge'], icon: 'drop', color: '#4d86a8', far: 3, sources: /^groundwater/ },
  { id: 'buoys', name: 'Buoys, Tides, Currents', group: 'Water and Air', on: true, kinds: ['buoy', 'gauge'], icon: 'wave', color: '#3f8fa8', far: 14 },
  { id: 'marine', name: 'Notices to Mariners', group: 'Water and Air', on: true, events: ['marine', 'port-call', 'bridge'], icon: 'anchor', color: '#4d6f8f', far: 7 },
  { id: 'sky', name: 'Sky and Satellites', group: 'Water and Air', on: true, events: ['astronomy', 'satellite-pass', 'launch'], icon: 'star', color: '#8f86c9', far: 99 },
  { id: 'weatheralerts', name: 'Weather Alerts', group: 'Water and Air', on: true, events: ['weather-alert', 'flood', 'lightning', 'emergency-alert'], icon: 'alert', color: '#c9574d', far: 99 },
  { id: 'radar', name: 'Precipitation Radar', group: 'Water and Air', on: false, icon: 'cloud', color: '#5b93c9', far: 99 },
  { id: 'cameras', name: 'Public Webcams', group: 'Water and Air', on: true, kinds: ['camera'], icon: 'camera', color: '#4f5a63', far: 5 },
  { id: '511', name: 'MnDOT 511', group: 'Roadways', on: true, events: ['crash', 'road-closure', 'construction', 'traffic', 'snow-emergency'], icon: 'cone', color: '#e0783a', far: 99, sources: /^mndot511:/ },
  { id: 'roadcond', name: 'Winter Road Conditions', group: 'Roadways', on: true, kinds: ['roadsegment'], icon: 'cloud', color: '#79b4d6', far: 99, sources: /^mndot511-cond:/ },
  { id: 'roads', name: 'Closures and Incidents', group: 'Roadways', on: true, events: ['traffic', 'road-closure', 'snow-emergency', 'flight-delay'], icon: 'cone', color: '#d9772b', far: 6 },
  { id: 'speed', name: 'Observed Road Speeds', group: 'Roadways', on: true, kinds: ['roadsegment', 'sign'], icon: 'car', color: '#9a9a4d', far: 99, notSources: /^mndot511-cond:/ },
  { id: 'construction', name: 'Street Work', group: 'Roadways', on: false, events: ['construction', 'public-works'], icon: 'cone', color: '#c9a23f', far: 3.2 },
  { id: 'bikes', name: 'Bike Share Docks', group: 'Roadways', on: true, kinds: ['bikeshare'], icon: 'bike', color: '#2f7fc1', far: 1.4 },
  { id: 'ev', name: 'EV Charging', group: 'Roadways', on: false, kinds: ['ev', 'parking'], events: ['parking', 'street-cleaning'], icon: 'bolt', color: '#4a9a6a', far: 3.5 },
  { id: 'crashes', name: 'Past Crashes', group: 'Roadways', on: false, events: ['crash'], icon: 'dot', color: '#a35b4d', far: 5, note: 'historical' },
  { id: 'counters', name: 'Bike and Traffic Counters', group: 'Roadways', on: false, kinds: ['sensor'], icon: 'dot', color: '#7f8a5d', far: 5, sources: /count/ },
  { id: 'sports', name: 'Games and Matches', group: 'City Events and Actions', on: true, events: ['sports'], icon: 'ball', color: '#c9574d', far: 16 },
  { id: 'stage', name: 'Concerts, Theater, Film', group: 'City Events and Actions', on: true, events: ['concert', 'theater', 'film', 'fireworks', 'parade', 'festival'], icon: 'note', color: '#b0568f', far: 6 },
  { id: 'culture', name: 'Museums, Talks, Campus', group: 'City Events and Actions', on: false, events: ['museum', 'lecture', 'university'], icon: 'book', color: '#6f7fb8', far: 4 },
  { id: 'community', name: 'Neighborhood Events and Markets', group: 'City Events and Actions', on: false, events: ['community', 'market', 'demonstration', 'news', 'other'], icon: 'flag', color: '#5f9a7a', far: 4, notSources: /osm|^court-/ },
  { id: 'venues', name: 'Venues', group: 'City Events and Actions', on: true, kinds: ['venue'], icon: 'venue', color: '#8a6f5a', far: 1.5 },
  { id: 'art', name: 'Public Art', group: 'City Events and Actions', on: false, kinds: ['art'], icon: 'art', color: '#b88a4d', far: 3 },
  { id: '311', name: '311 Requests', group: 'City Events and Actions', on: false, events: ['311'], icon: 'dot', color: '#4f8fb8', far: 5 },
  { id: 'dev', name: 'Development and Permits', group: 'City Events and Actions', on: false, events: ['development', 'permit', 'business'], icon: 'crane', color: '#b8864d', far: 5 },
  { id: 'meetings', name: 'Public Meetings', group: 'City Events and Actions', on: false, events: ['public-meeting'], icon: 'gavel', color: '#6d6f7a', far: 8 },
  { id: 'courts', name: 'Court Rulings', group: 'City Events and Actions', on: false, events: ['news'], icon: 'gavel', color: '#7a6a8f', far: 8, sources: /^court-/ },
  { id: 'outages', name: 'Outages and Water Mains', group: 'City Events and Actions', on: true, events: ['power-outage', 'water-main', 'internet-outage'], icon: 'bolt', color: '#d98a2b', far: 14 },
  { id: 'safety', name: 'Published Safety Reports', group: 'City Events and Actions', on: false, events: ['crime-report', 'fire-report'], icon: 'dot', color: '#7a7f88', far: 30, note: 'historical' },
  { id: 'wildlife', name: 'Wildlife Sightings', group: 'Nature', on: false, kinds: ['wildlife'], events: ['wildlife'], icon: 'bird', color: '#5f8f4d', far: 12 },
  { id: 'air-sensors', name: 'Weather and Environment Sensors', group: 'Nature', on: false, kinds: ['sensor'], events: ['water-quality', 'air-quality', 'earthquake'], icon: 'sensor', color: '#5f9a9a', far: 24, notSources: /count/ },
  { id: 'infra', name: 'Internet and Radio', group: 'World', on: false, kinds: ['radio', 'satellite', 'place', 'other'], events: ['other'], icon: 'sensor', color: '#7a6fb0', far: 24, sources: /./ },
];
// a city may call a layer by its own name, move a group, add a note, or leave a layer out
for (const l of LAYERS) {
  const n = CITY.text?.layers?.[l.id]; if (n) l.name = n;
  const g = CITY.text?.groups?.[l.group]; if (g) l.group = g;
  const note = CITY.text?.layerNotes?.[l.id]; if (note) l.note = note;
}
const omit = new Set(CITY.text?.omitLayers ?? []);
if (omit.size) for (let i = LAYERS.length - 1; i >= 0; i--) if (omit.has(LAYERS[i].id)) LAYERS.splice(i, 1);
const eMap = new Map<string, Layer[]>(), vMap = new Map<string, Layer[]>();
for (const l of LAYERS) { for (const k of l.kinds ?? []) eMap.set(k, [...(eMap.get(k) ?? []), l]); for (const k of l.events ?? []) vMap.set(k, [...(vMap.get(k) ?? []), l]); }
const choose = (ls: Layer[] | undefined, src: string) => ls?.find((l) => (!l.sources || l.sources.test(src)) && (!l.notSources || !l.notSources.test(src)));
export const layerOfEntity = (e: Entity) => choose(eMap.get(e.kind), e.source);
export const layerOfEvent = (e: CityEvent) => choose(vMap.get(e.kind), e.source);
const KEY = 'lb.layers';
try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); for (const l of LAYERS) if (l.id in s) l.on = !!s[l.id]; } catch { /* private mode */ }
export const layer = (id: string) => LAYERS.find((l) => l.id === id)!;
/** A layer that arrives after start (a baked overlay): placed before the last group, with the choice the visitor saved for it. */
export function addLayer(l: Layer) { if (LAYERS.some((x) => x.id === l.id)) return; try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); if (l.id in s) l.on = !!s[l.id]; } catch { /* private mode */ } const i = LAYERS.findIndex((x) => x.group === 'World'); LAYERS.splice(i < 0 ? LAYERS.length : i, 0, l); }
export const saveLayers = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(LAYERS.map((l) => [l.id, l.on])))); } catch { /* ignore */ } };
