import { inflateRawSync } from 'node:zlib';
import { csv } from '../../core/adapter.ts';

/** Just enough protobuf for GTFS-realtime: fields by number, each a list of varints, 32/64-bit values or byte slices. */
type Field = number | bigint | Buffer;
export function pb(buf: Buffer): Map<number, Field[]> {
  const out = new Map<number, Field[]>(); let i = 0;
  // Fast float path for the usual small values; a genuinely huge varint (a sign-extended negative int32, e.g. an "early"
  // GTFS delay) loses precision as a float, so re-read just that one precisely as a BigInt. Tags and lengths are never this big.
  const varint = () => { const start = i; let r = 0, m = 1, b; do { if (i >= buf.length) throw new Error('truncated protobuf'); b = buf[i++]; r += (b & 127) * m; m *= 128; } while (b & 128); if (r > 9007199254740991) { let bi = 0n; for (let j = start; j < i; j++) bi |= BigInt(buf[j] & 127) << BigInt((j - start) * 7); return bi; } return r; };
  while (i < buf.length) {
    const tag = Number(varint()), no = Math.floor(tag / 8), wt = tag & 7; let v: Field;
    if (wt === 0) v = varint();
    else if (wt === 1) { v = buf.subarray(i, i + 8); i += 8; }
    else if (wt === 2) { const n = Number(varint()); if (i + n > buf.length) throw new Error('truncated protobuf'); v = buf.subarray(i, i + n); i += n; }
    else if (wt === 5) { v = buf.readFloatLE(i); i += 4; }
    else throw new Error('bad protobuf wire type ' + wt);
    (out.get(no) ?? out.set(no, []).get(no)!).push(v);
  }
  return out;
}
const msg = (m: Map<number, Field[]> | undefined, n: number) => { const v = m?.get(n)?.[0]; return Buffer.isBuffer(v) ? pb(v) : undefined; };
const str = (m: Map<number, Field[]> | undefined, n: number) => { const v = m?.get(n)?.[0]; return Buffer.isBuffer(v) ? v.toString('utf8') : undefined; };
const num = (m: Map<number, Field[]> | undefined, n: number) => { const v = m?.get(n)?.[0]; return typeof v === 'number' ? v : undefined; };
/** A signed int32 field: positive values come through as a number; a sign-extended negative arrives as a BigInt. */
const snum = (m: Map<number, Field[]> | undefined, n: number) => { const v = m?.get(n)?.[0]; return typeof v === 'number' ? v : typeof v === 'bigint' ? Number(BigInt.asIntN(32, v)) : undefined; };

export interface RtVehicle { id: string; label?: string; trip?: string; route?: string; lat: number; lon: number; bearing?: number; speed?: number; t?: number; status?: number; stop?: string; occupancy?: number }
/** GTFS-realtime VehiclePositions. */
export function vehiclePositions(buf: Buffer): { t?: number; vehicles: RtVehicle[] } {
  const feed = pb(buf), head = msg(feed, 1), vehicles: RtVehicle[] = [];
  for (const e of feed.get(2) ?? []) {
    if (!Buffer.isBuffer(e)) continue;
    const ent = pb(e), v = msg(ent, 4), pos = msg(v, 2), trip = msg(v, 1), desc = msg(v, 8);
    const lat = num(pos, 1), lon = num(pos, 2); if (lat == null || lon == null || (!lat && !lon)) continue;
    const t = num(v, 5);
    vehicles.push({
      id: str(desc, 1) ?? str(ent, 1) ?? '', label: str(desc, 2), trip: str(trip, 1), route: str(trip, 5), lat, lon, bearing: num(pos, 3), speed: num(pos, 5),
      t: t ? t * 1000 : undefined, status: num(v, 4), stop: str(v, 7), occupancy: num(v, 9),
    });
  }
  const t = num(head, 3);
  return { t: t ? t * 1000 : undefined, vehicles };
}

/** Read selected files from a GTFS zip (central directory, stored or deflated; no zip64). `maxBytes` caps each
 *  file's inflated size (default 50 MB); raise it for a large feed's stop_times.txt. */
export function unzip(buf: Buffer, names: string[], maxBytes = 50e6): Record<string, string> {
  const out: Record<string, string> = {};
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let k = 0; k < n && buf.readUInt32LE(p) === 0x02014b50; k++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    if (names.includes(name)) {
      const data = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), body = buf.subarray(data, data + size);
      out[name] = (method === 8 ? inflateRawSync(body, { maxOutputLength: maxBytes }) : body).toString('utf8');
    }
    p += 46 + nl + xl + cl;
  }
  return out;
}

/**
 * Inflate ONE entry of a zip and hand each line to `onLine`, without ever holding the whole decompressed text as
 * a single JS string or a `.split('\n')` array. For a huge member — MARTA's stop_times.txt is ~140 MB, ~1.8M
 * lines — that split keeps 1.8M substrings (each pinning the 140 MB parent) alive at once; here only the flat
 * inflated Buffer is held transiently, and the callback decides per line how much (if any) to decode. Returns
 * false if the entry is absent.
 */
export function unzipLines(buf: Buffer, name: string, onLine: (raw: Buffer, start: number, end: number) => void, maxBytes = 300e6): boolean {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let k = 0; k < n && buf.readUInt32LE(p) === 0x02014b50; k++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + nl) === name) {
      const data = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), body = buf.subarray(data, data + size);
      const raw = method === 8 ? inflateRawSync(body, { maxOutputLength: maxBytes }) : body;
      // Hand each line to the callback as (buffer, start, end) rather than a decoded string, so the caller can
      // reject an unwanted row by reading just its first field — the whole line is never turned into a string.
      let start = 0;
      for (let i = 0; i < raw.length; i++) if (raw[i] === 10) { onLine(raw, start, i > start && raw[i - 1] === 13 ? i - 1 : i); start = i + 1; }
      if (start < raw.length) onLine(raw, start, raw.length);
      return true;
    }
    p += 46 + nl + xl + cl;
  }
  return false;
}

export interface GtfsRoute { name: string; color?: string; /** route_short_name, the number or letter riders use */ short?: string; /** GTFS route_type */ type?: number }
function routesFrom(text: string): Record<string, GtfsRoute> {
  const out: Record<string, GtfsRoute> = {};
  for (const r of csv(text)) {
    const raw = r.route_long_name || r.route_short_name || '';
    const name = raw ? transitLabel(raw) || raw : '';
    out[r.route_id] = { name, color: /^[0-9a-f]{6}$/i.test(r.route_color) ? '#' + r.route_color : undefined, short: r.route_short_name || undefined, type: r.route_type === '' || r.route_type == null ? undefined : +r.route_type };
  }
  return out;
}
export function gtfsRoutes(zip: Buffer): Record<string, GtfsRoute> {
  return routesFrom(unzip(zip, ['routes.txt'])['routes.txt'] ?? '');
}

const SIDE = /^(FS|NS|MB|EB|WB|NB|SB)$/i;
const QUAD = /^(NW|NE|SW|SE)$/i;

/**
 * A GTFS name as a rider would read it. Headsigns and stops are stored in capitals, with the side of the
 * street glued on (FS, NS, MB, EB, WB, NB, SB, BAY J). That comes off here, once, before anything is shown.
 */
export function transitLabel(raw: string): string {
  if (raw === 'Out of service / no trip') return raw;
  // Bay codes are an all-caps GTFS suffix ("BAY J"). A mixed-case name can be the bay itself.
  const caps = raw === raw.toUpperCase();
  const cleaned = (caps ? raw.replace(/\bBAY\s+[A-Z0-9]+\b/gi, ' ') : raw).replace(/[@+]/g, ' & ');
  const words: string[] = [];
  for (const tok of cleaned.split(/[\s,]+/)) {
    const trimmed = tok.trim();
    if (trimmed === '-' || trimmed === '–' || trimmed === '—') { if (words.at(-1) !== '–') words.push('–'); continue; }
    const bare = trimmed.replace(/^[^A-Za-z0-9&]+|[^A-Za-z0-9&]+$/g, '');
    if (!bare || SIDE.test(bare)) continue;
    if (bare === '&' || /^AT$/i.test(bare)) { if (words.at(-1) !== '&') words.push('&'); continue; }
    words.push(labelWord(bare));
  }
  while (words[0] === '&' || words[0] === '–') words.shift();
  while (words.at(-1) === '&' || words.at(-1) === '–') words.pop();
  return words.join(' ');
}

/**
 * A headsign often repeats the route number ("699 Monument Dr"). The number is already the card's
 * headline, so it comes off here. A headsign that is only the number stays, so the row is not blank.
 */
export function stripRoutePrefix(headsign: string, short?: string): string {
  const s = (short ?? '').trim();
  if (!s || !headsign || headsign === 'Out of service / no trip') return headsign;
  const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`^${esc}(?:\\s*[–—-]\\s*|\\s+)`, 'i').exec(headsign);
  if (!m) return headsign;
  const rest = headsign.slice(m[0].length).trim();
  return rest || headsign;
}

/** WMATA BusPositions often prefix a four- or five-digit trip code before the destination. */
export function stripMetrobusTripCode(headsign: string): string {
  if (!headsign || headsign === 'Out of service / no trip') return headsign;
  const m = /^(\d{4,5})\s*[–—-]\s*(.+)$/.exec(headsign.trim());
  return m ? m[2].trim() : headsign;
}

function labelWord(w: string): string {
  // "D.C." and "U.S." stay initials. A trailing period is restored so the token reads as a name.
  if (/^(?:[A-Za-z]\.)+[A-Za-z]?$/.test(w)) return w.replace(/[A-Za-z]/g, (c) => c.toUpperCase()).replace(/\.$/, '') + '.';
  if (QUAD.test(w) || /^[NSEW]$/i.test(w)) return w.toUpperCase();
  const ord = /^(\d+)(st|nd|rd|th)$/i.exec(w);
  if (ord) return ord[1] + ord[2].toLowerCase();
  if (/[a-z]/.test(w) && /[A-Z]/.test(w)) return w;
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

export interface GtfsTrip { /** trip_headsign */ headsign?: string; route?: string; shape?: string; /** direction_id */ dir?: number }
/** trips.txt: headsign, route, shape and direction, keyed by trip_id. In memory only. */
export function gtfsTrips(text: string): Record<string, GtfsTrip> {
  const out: Record<string, GtfsTrip> = {};
  for (const r of csv(text)) {
    if (!r.trip_id) continue;
    const d = r.direction_id;
    const head = r.trip_headsign ? transitLabel(r.trip_headsign) : '';
    out[r.trip_id] = { headsign: head || undefined, route: r.route_id || undefined, shape: r.shape_id || undefined, dir: d === '' || d == null ? undefined : +d };
  }
  return out;
}
/** stops.txt names, keyed by stop_id and, when it differs, by stop_code. A realtime feed may use either. */
export function gtfsStops(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of csv(text)) {
    if (!r.stop_name) continue;
    const name = transitLabel(r.stop_name) || r.stop_name;
    if (r.stop_id) out[r.stop_id] = name;
    const code = (r.stop_code ?? '').trim();
    if (code && code !== r.stop_id) out[code] = name;
  }
  return out;
}
export interface GtfsStop { lat: number; lon: number; name: string }
/** stops.txt with coordinates, keyed by stop_id. */
export function gtfsStopCoords(text: string): Record<string, GtfsStop> {
  const out: Record<string, GtfsStop> = {};
  for (const r of csv(text)) {
    const lat = parseFloat(r.stop_lat), lon = parseFloat(r.stop_lon);
    if (!r.stop_id || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out[r.stop_id] = { lat, lon, name: transitLabel(r.stop_name || '') || r.stop_name || r.stop_id };
  }
  return out;
}
/** shapes.txt → ordered [lat, lon] per shape_id. */
export function gtfsShapes(text: string): Record<string, [number, number][]> {
  const pts: Record<string, { seq: number; lat: number; lon: number }[]> = {};
  for (const r of csv(text)) {
    const lat = parseFloat(r.shape_pt_lat), lon = parseFloat(r.shape_pt_lon), seq = parseFloat(r.shape_pt_sequence);
    if (!r.shape_id || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    (pts[r.shape_id] ??= []).push({ seq: Number.isFinite(seq) ? seq : (pts[r.shape_id]?.length ?? 0), lat, lon });
  }
  const out: Record<string, [number, number][]> = {};
  for (const [id, a] of Object.entries(pts)) { a.sort((x, y) => x.seq - y.seq); out[id] = a.map((p) => [p.lat, p.lon] as [number, number]); }
  return out;
}
export interface GtfsStopTime { stop: string; seq: number; arr?: number; dep?: number }
/** stop_times.txt → ordered stops per trip_id; arr/dep as seconds after midnight (may exceed 86400 for after-midnight trips). */
export function gtfsStopTimes(text: string): Record<string, GtfsStopTime[]> {
  const hms = (s: string) => { const m = /^(\d+):(\d+):(\d+)$/.exec((s || '').trim()); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : undefined; };
  const out: Record<string, GtfsStopTime[]> = {};
  for (const r of csv(text)) {
    if (!r.trip_id || !r.stop_id) continue;
    (out[r.trip_id] ??= []).push({ stop: r.stop_id, seq: parseInt(r.stop_sequence, 10) || 0, arr: hms(r.arrival_time), dep: hms(r.departure_time) });
  }
  for (const a of Object.values(out)) a.sort((x, y) => x.seq - y.seq);
  return out;
}

/**
 * Names from a stop directory whose ids are the ones realtime uses. WMATA's static GTFS stop_id is seven
 * digits and its realtime stop id is two to five; this is the crosswalk. Nothing is written.
 */
export function stopDirectoryNames(body: unknown): Record<string, string> {
  const rows = Array.isArray(body) ? body
    : body && typeof body === 'object' && Array.isArray((body as { stops?: unknown }).stops) ? (body as { stops: unknown[] }).stops
    : [];
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const raw = String(r.stop_name ?? r.Name ?? '').trim();
    if (!raw) continue;
    const name = transitLabel(raw) || raw;
    for (const key of [r.stop_id, r.stop_code, r.StopID]) {
      const id = String(key ?? '').trim();
      if (id && id !== name) out[id] = name;
    }
  }
  return out;
}

/** routes, trips and stops from one static GTFS zip. Kept in memory by the caller; nothing is written. */
export function gtfsBundle(zip: Buffer): { routes: Record<string, GtfsRoute>; trips: Record<string, GtfsTrip>; stops: Record<string, string> } {
  const f = unzip(zip, ['routes.txt', 'trips.txt', 'stops.txt']);
  return { routes: routesFrom(f['routes.txt'] ?? ''), trips: gtfsTrips(f['trips.txt'] ?? ''), stops: gtfsStops(f['stops.txt'] ?? '') };
}

export interface RtStop { stop?: string; seq?: number; /** epoch ms, departure or arrival */ t?: number; /** seconds behind schedule (+ late, - early) when the feed states it */ delay?: number; skip?: boolean }
export interface RtTrip { trip?: string; route?: string; dir?: number; vehicle?: string; stops: RtStop[] }
/** GTFS-realtime TripUpdates. */
export function tripUpdates(buf: Buffer): { t?: number; trips: RtTrip[] } {
  const feed = pb(buf), head = msg(feed, 1), trips: RtTrip[] = [];
  for (const e of feed.get(2) ?? []) {
    if (!Buffer.isBuffer(e)) continue;
    const ent = pb(e), tu = msg(ent, 3); if (!tu) continue;
    const trip = msg(tu, 1), veh = msg(tu, 3), stops: RtStop[] = [];
    for (const raw of tu.get(2) ?? []) {
      if (!Buffer.isBuffer(raw)) continue;
      const st = pb(raw), dep = msg(st, 3), arr = msg(st, 2), time = num(dep, 2) ?? num(arr, 2), rel = num(st, 5), delay = snum(dep, 1) ?? snum(arr, 1);
      stops.push({ stop: str(st, 4), seq: num(st, 1), t: time ? time * 1000 : undefined, delay, skip: rel === 1 });
    }
    trips.push({ trip: str(trip, 1), route: str(trip, 5), dir: num(trip, 6), vehicle: str(veh, 1), stops });
  }
  const t = num(head, 3);
  return { t: t ? t * 1000 : undefined, trips };
}
