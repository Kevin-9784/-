/** World economy and fuel market. */
import { REGIONS } from '../data/countries';
import type { Airline, GameState, Hedge } from './types';
import { gauss, newId, rand } from './rng';
import { DAY, dayStart } from './time';
import { post, fmtM } from './finance';

export const FUEL_BASE = 780; // USD per tonne of jet fuel (gameplay baseline)

export function initWorld(s: GameState): void {
  const regions: Record<string, number> = {};
  for (const r of Object.keys(REGIONS)) regions[r] = 1 + (rand(s) - 0.5) * 0.06;
  const fuelRegional: Record<string, number> = { NA: 0.97, CA: 1.04, SA: 1.06, EU: 1.03, ME: 0.9, AF: 1.12, SAS: 1.05, EAS: 1.02, SEA: 1.0, OC: 1.08, CIS: 0.95 };
  s.world = {
    economy: { global: 1, regions, inflation: 0.025, interestBase: 4.0, trend: 0.0002 },
    fuel: { price: FUEL_BASE * s.settings.fuelPriceMult, base: FUEL_BASE, trend: 0, regional: fuelRegional, history: [], shock: 0 },
    events: [], eventHistory: [], sanctions: [], carbonPrice: 70, techLevel: 1, restrictedPairs: [],
  };
}

/** Daily economy & fuel random walk (mean reverting) with event shocks. */
export function economyDaily(s: GameState): void {
  const e = s.world.economy;
  let evEcon = 1;
  for (const ev of s.world.events) if (ev.effects.economy && ev.scope.global) evEcon *= ev.effects.economy;
  const targetG = (1 + e.trend * 30) * evEcon;
  e.global += (targetG - e.global) * 0.02 + gauss(s) * 0.002 * s.settings.economyDifficulty;
  e.global = Math.max(0.5, Math.min(1.5, e.global));
  for (const r of Object.keys(e.regions)) {
    let ev = 1;
    for (const x of s.world.events) if (x.effects.economy && x.scope.region === r) ev *= x.effects.economy;
    e.regions[r] += (e.global * ev - e.regions[r]) * 0.03 + gauss(s) * 0.003;
    e.regions[r] = Math.max(0.4, Math.min(1.6, e.regions[r]));
  }
  e.interestBase = Math.max(0.5, Math.min(12, e.interestBase + (e.inflation - 0.025) * 0.05 + gauss(s) * 0.01));
  e.inflation = Math.max(-0.01, Math.min(0.12, e.inflation + (0.025 - e.inflation) * 0.01 + gauss(s) * 0.0008));
  // fuel
  const f = s.world.fuel;
  let evFuel = 1;
  for (const x of s.world.events) if (x.effects.fuel) evFuel *= x.effects.fuel;
  const target = f.base * s.settings.fuelPriceMult * (0.85 + 0.15 * e.global) * evFuel * (1 + e.inflation * 0);
  f.price += (target - f.price) * 0.025 + gauss(s) * f.price * 0.012;
  f.price = Math.max(f.base * 0.35, Math.min(f.base * 3.5, f.price));
  f.trend = (target - f.price) / f.price;
  const d = dayStart(s.time);
  if (!f.history.length || f.history[f.history.length - 1].d !== d) {
    f.history.push({ d, p: Math.round(f.price) });
    if (f.history.length > 1900) f.history.shift();
  }
  s.world.carbonPrice = Math.max(10, s.world.carbonPrice + gauss(s) * 0.6 + (75 - s.world.carbonPrice) * 0.005);
}

/** Expected fuel price path (mean-reversion forecast) with uncertainty band. */
export function fuelForecast(s: GameState, days: number): { d: number; mid: number; lo: number; hi: number }[] {
  const f = s.world.fuel;
  const target = f.base * s.settings.fuelPriceMult * (0.85 + 0.15 * s.world.economy.global);
  let p = f.price;
  const out = [];
  for (let i = 1; i <= days; i++) {
    p += (target - p) * 0.025;
    const sd = f.price * 0.012 * Math.sqrt(i) * 1.2;
    out.push({ d: s.time + i * DAY, mid: p, lo: Math.max(0, p - 1.64 * sd), hi: p + 1.64 * sd });
  }
  return out;
}

/** Fuel hedge quote: forward price = expected price + risk premium. */
export function hedgeQuote(s: GameState, months: number) {
  const fc = fuelForecast(s, Math.round(months * 30));
  const avg = fc.reduce((a, x) => a + x.mid, 0) / fc.length;
  const premium = 0.015 + months * 0.004;
  return { price: Math.round(avg * (1 + premium)), feePct: 0.01 };
}
export function buyHedge(s: GameState, al: Airline, pct: number, months: number, estMonthlyFuelT: number): Hedge | string {
  if (pct <= 0 || pct > 0.8) return 'Hedge between 5% and 80% of consumption.';
  if (months < 1 || months > 24) return 'Hedge horizon 1-24 months.';
  const existing = al.hedges.filter((h) => h.endAt > s.time).reduce((a, h) => a + h.pct, 0);
  if (existing + pct > 0.8) return `Total hedge cover cannot exceed 80% (currently ${(existing * 100).toFixed(0)}%).`;
  const q = hedgeQuote(s, months);
  const fee = estMonthlyFuelT * months * pct * q.price * q.feePct;
  if (al.cash < fee) return `Hedge arrangement fee ${fmtM(fee)} required.`;
  post(s, al, 'hedge_loss', -fee, `Fuel hedge arrangement fee (${(pct * 100).toFixed(0)}% / ${months} months)`);
  const h: Hedge = { id: newId(s, 'hg'), pct, price: q.price, startAt: s.time, endAt: s.time + months * 30.44 * DAY, premium: fee };
  al.hedges.push(h);
  return h;
}
