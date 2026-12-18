import { defineAdapter } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';

/**
 * Hourly electricity demand and generation by fuel from the EIA-930 Hourly Electric Grid Monitor (U.S. Energy
 * Information Administration). The feed covers one balancing authority, chosen from the city's state: MISO for the
 * Twin Cities, the Southern Company area (SOCO) for Atlanta. Needs a free EIA API key; polled once an hour.
 */
const BA: Record<string, string> = { MN: 'MISO', WI: 'MISO', IA: 'MISO', ND: 'MISO', SD: 'MISO', IL: 'MISO', IN: 'MISO', MI: 'MISO', MO: 'MISO', AR: 'MISO', MS: 'MISO', LA: 'MISO', GA: 'SOCO', AL: 'SOCO' };
const REGION = (CITY.areas?.states ?? []).map((s) => BA[s]).find(Boolean);
/** Fuel type-names worth charting (EIA also reports battery/pumped storage, which net to small or negative). */
const FUEL: Record<string, string> = { 'Natural Gas': 'Natural Gas', Coal: 'Coal', Nuclear: 'Nuclear', Wind: 'Wind', Solar: 'Solar', Hydro: 'Hydro', Petroleum: 'Oil', Other: 'Other' };

export default REGION
  ? defineAdapter({
      id: 'eia-grid',
      intervalMs: 3600e3,
      staleAfterMs: 3 * 3600e3,
      requires: ['EIA_API_KEY'],
      async poll(ctx) {
        const key = ctx.secret('EIA_API_KEY')!;
        // EIA's WAF rejects the engine's default User-Agent (and browser-like ones), so send a plain generic client UA.
        const headers = { 'user-agent': 'data-fetcher/1.0' };
        const q = (path: string, extra = '', length = 40) => `https://api.eia.gov/v2/electricity/rto/${path}/data/?api_key=${key}&frequency=hourly&data%5B0%5D=value&facets%5Brespondent%5D%5B%5D=${REGION}${extra}&sort%5B0%5D%5Bcolumn%5D=period&sort%5B0%5D%5Bdirection%5D=desc&length=${length}`;
        const fuel = await ctx.json<any>(q('fuel-type-data'), { timeoutMs: 30e3, headers });
        const frows: any[] = fuel?.response?.data ?? [];
        if (!frows.length) throw new Error('no EIA fuel-type data');
        const period: string = frows[0].period;
        const mix = frows.filter((r) => r.period === period && FUEL[r['type-name']] && +r.value > 0).map((r) => ({ fuel: FUEL[r['type-name']], mw: Math.round(+r.value) })).sort((a, b) => b.mw - a.mw);
        const totalMw = mix.reduce((s, x) => s + x.mw, 0);
        // region-data returns many future day-ahead-forecast (DF) rows before the latest actual demand (D), so fetch a wide window.
        const reg = await ctx.json<any>(q('region-data', '&facets%5Btype%5D%5B%5D=D&facets%5Btype%5D%5B%5D=DF', 96), { timeoutMs: 30e3, headers }).catch((e) => { ctx.log('region-data failed: ' + String(e).slice(0, 120)); return null; });
        const rrows: any[] = reg?.response?.data ?? [];
        const demand = rrows.find((r) => r.type === 'D');
        if (reg && !demand) ctx.log('region-data: no D row in ' + rrows.length + ' rows');
        const fc = demand ? rrows.find((r) => r.type === 'DF' && r.period === demand.period) : undefined;
        ctx.env('eia', {
          market: REGION, source: 'EIA', totalMw, mix,
          demandMw: demand ? Math.round(+demand.value) : undefined,
          forecastMw: fc ? Math.round(+fc.value) : undefined, asOf: period,
        }, Date.now(), 'observed');
      },
    })
  : [];
