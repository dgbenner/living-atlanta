import { defineAdapter, ts } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';

/**
 * Reservoir and lake levels from the USGS OGC water-data API (public domain, keyless). Reads the sites named in the
 * city file's `reservoirs`, which may lie outside the map bounds — a city's water supply often does, like Lake Lanier
 * north of Atlanta. Emits one `reservoir` env reading carrying each site's surface elevation and storage, so the
 * Nature tab and ticker can show how full the supply is. Polled every half hour.
 */
const FT = 0.3048;
const SITES = CITY.reservoirs ?? [];
const num = (v: unknown) => { const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN; return Number.isFinite(n) && n > -9e5 ? n : NaN; };

export default SITES.length
  ? defineAdapter({
      id: 'usgs-reservoirs',
      intervalMs: 30 * 60e3,
      staleAfterMs: 3 * 3600e3,
      optional: ['USGS_API_KEY'],
      async poll(ctx) {
        const key = ctx.secret('USGS_API_KEY'), headers: Record<string, string> = key ? { 'x-api-key': key } : {};
        const B = 'https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items';
        const sites = (await Promise.all(SITES.map(async (s) => {
          const d = await ctx.json<any>(`${B}?f=json&monitoring_location_id=USGS-${s.id}&limit=200`, { headers, timeoutMs: 40e3 }).catch(() => null);
          let elevFt: number | undefined, storageKaf: number | undefined, t = 0;
          for (const f of d?.features ?? []) {
            const p = f.properties, v = num(p?.value), tt = ts(p?.time) ?? 0; if (!Number.isFinite(v)) continue;
            if (p.parameter_code === '00062') { elevFt = Math.round(v * 100) / 100; t = Math.max(t, tt); }
            else if (p.parameter_code === '72036') { storageKaf = Math.round(v); t = Math.max(t, tt); }
          }
          if (elevFt == null && storageKaf == null) return null;
          const belowFullFt = s.full != null && elevFt != null ? Math.round((s.full - elevFt) * 10) / 10 : undefined;
          return { id: s.id, label: s.label, elevFt, elevM: elevFt != null ? Math.round(elevFt * FT * 100) / 100 : undefined, storageKaf, full: s.full, belowFullFt, asOf: t || undefined };
        }))).filter(Boolean) as { asOf?: number }[];
        if (!sites.length) throw new Error('no current USGS reservoir readings');
        const newest = Math.max(...sites.map((s) => s.asOf ?? 0), 0) || Date.now();
        ctx.env('reservoir', { source: 'USGS', sites }, newest, 'observed');
      },
    })
  : [];
