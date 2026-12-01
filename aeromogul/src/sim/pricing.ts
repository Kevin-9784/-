/** Ticket pricing: manual, automatic (load-factor targeting), competitor-matching and AI-assisted optimisation. */
import type { GameState, Route } from './types';
import { getNetwork, estimateMarketFor } from './demand';
import { routeAircraft, routeStats, flightEconomics, routeWeeklyFreq } from './routes';
import { acType } from './perf';

export const PRICE_MIN = 0.4, PRICE_MAX = 3.0;
const clamp = (v: number) => Math.max(PRICE_MIN, Math.min(PRICE_MAX, v));

export function competitorPrice(s: GameState, r: Route): { price: number; n: number } {
  const net = getNetwork(s);
  let w = 0, sum = 0; const set = new Set<string>();
  for (const mk of [`${r.a}|${r.b}`, `${r.b}|${r.a}`]) for (const o of net.offers.get(mk) ?? []) {
    if (o.airlineId === r.airlineId) continue;
    w += o.freqWeek; sum += o.priceY * o.freqWeek; set.add(o.airlineId);
  }
  return { price: w ? sum / w : 1, n: set.size };
}

export function pricingDaily(s: GameState): void {
  for (const r of Object.values(s.routes)) {
    const al = s.airlines[r.airlineId];
    if (!al || r.pricingMode === 'manual') continue;
    const st = routeStats(r, 7);
    if (r.pricingMode === 'auto') {
      if (st.flights < 2) continue;
      const target = al.personality === 'lowcost' ? 0.9 : al.personality === 'premium' ? 0.78 : 0.84;
      let adj = 0;
      if (st.lf > target + 0.08) adj = 0.03; else if (st.lf > target + 0.02) adj = 0.012;
      else if (st.lf < target - 0.25) adj = -0.035; else if (st.lf < target - 0.1) adj = -0.015;
      r.priceY = clamp(r.priceY * (1 + adj)); r.priceJ = clamp(r.priceJ * (1 + adj * 0.7)); r.priceF = clamp(r.priceF * (1 + adj * 0.5));
    } else if (r.pricingMode === 'competitor') {
      const cp = competitorPrice(s, r);
      if (!cp.n) continue;
      const target = cp.price * (al.personality === 'lowcost' ? 0.9 : al.personality === 'premium' ? 1.08 : 0.98);
      r.priceY = clamp(r.priceY + (target - r.priceY) * 0.25);
    }
  }
}

/** Grid-search the economy fare multiplier that maximises estimated weekly route profit. */
export function optimizePrice(s: GameState, routeId: string): { y: number; j: number; f: number; profitWeek: number; currentProfitWeek: number; lf: number } | null {
  const r = s.routes[routeId];
  if (!r) return null;
  const al = s.airlines[r.airlineId];
  const acs = routeAircraft(s, routeId);
  if (!acs.length) return null;
  const ac = acs[0];
  const t = acType(ac);
  const freq = routeWeeklyFreq(s, routeId) / 2;
  const evalAt = (py: number) => {
    const pj = r.priceJ * (py / r.priceY) ** 0.5, pf = r.priceF * (py / r.priceY) ** 0.4;
    let profit = 0, pax = 0;
    for (const [from, to] of [[r.a, r.b], [r.b, r.a]]) {
      const fpd = Math.max(0.01, freq / 7);
      const full = estimateMarketFor(s, al.id, from, to, { freqWeek: freq, cabin: ac.cabin, cargoKgPerFlight: t.bellyCargoT * 600, priceY: py, priceJ: pj, priceF: pf }, true);
      const p = { y: full.paxY / fpd, j: full.paxJ / fpd, f: full.paxF / fpd, conn: 0 };
      const e = flightEconomics(s, al, t, ac.cabin, from, to, p, Math.min(t.bellyCargoT * 600, full.cargoKg / fpd), { y: py, j: pj, f: pf, cargo: r.priceCargo });
      profit += e.profit * freq;
      pax += (p.y + p.j + p.f) * freq;
    }
    return { profit, pax, pj, pf };
  };
  const cur = evalAt(r.priceY);
  let best = { py: r.priceY, ...cur };
  for (let py = 0.5; py <= 2.2; py += 0.05) {
    const v = evalAt(py);
    if (v.profit > best.profit) best = { py, ...v };
  }
  const seatsWeek = (ac.cabin.y + ac.cabin.j + ac.cabin.f) * freq * 2;
  return { y: Math.round(best.py * 100) / 100, j: Math.round(best.pj * 100) / 100, f: Math.round(best.pf * 100) / 100, profitWeek: best.profit, currentProfitWeek: cur.profit, lf: seatsWeek ? best.pax / seatsWeek : 0 };
}
