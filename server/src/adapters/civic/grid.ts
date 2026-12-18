import { defineAdapter } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';

/** The MISO footprint (central US). A city outside it gets no MISO feed; Atlanta, in the Southern Company area, is one such. */
const MISO = new Set(['MN', 'WI', 'IA', 'ND', 'SD', 'IL', 'IN', 'MI', 'MO', 'AR', 'MS', 'LA', 'TX', 'KY', 'MT']);
const inMiso = (CITY.areas?.states ?? []).some((s) => MISO.has(s));

/** MISO real-time generation by fuel for the whole market (the city's grid region), every five minutes. */
export default inMiso
  ? defineAdapter({
      id: 'miso-grid',
      intervalMs: 5 * 60e3,
      staleAfterMs: 20 * 60e3,
      async poll(ctx) {
        const d = await ctx.json<any>('https://public-api.misoenergy.org/api/FuelMix', { timeoutMs: 20e3 });
        const types: any[] = d?.Fuel?.Type ?? [];
        const mix = types.map((t) => ({ fuel: String(t.CATEGORY), mw: Math.max(0, Math.round(+t.ACT || 0)) })).filter((x) => x.fuel && x.fuel !== 'Other').sort((a, b) => b.mw - a.mw);
        if (!mix.length) throw new Error('no MISO fuel mix in response');
        const total = Math.round(+d.TotalMW || mix.reduce((s, x) => s + x.mw, 0));
        const obs = Date.parse((types[0]?.INTERVALEST ?? '') + ' EST') || Date.now();
        ctx.env('grid', { market: 'MISO', totalMw: total, mix, asOf: d.RefId ?? null }, obs, 'observed');
      },
    })
  : [];
