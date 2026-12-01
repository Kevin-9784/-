/** Airline metrics, rankings and helpers for charts. */
import { COUNTRIES } from '../data/countries';
import type { Airline, GameState } from './types';
import { ap } from './world';
import { sumCategories, incomeStatement, balanceSheet } from './finance';
import { routeStats } from './routes';

export interface AirlineMetrics {
  id: string; name: string; isPlayer: boolean; color: string;
  revenue365: number; profit365: number; revenue30: number; profit30: number;
  fleet: number; pax30: number; paxYear: number; cargoT30: number; routes: number; countries: number; continents: number;
  reputation: number; safety: number; punctuality: number; satisfaction: number; airportsOwned: number;
  marketShare: number; influence: number; equity: number; bankrupt: boolean; lf: number;
}
export function airlineMetrics(s: GameState, al: Airline): AirlineMetrics {
  const y = incomeStatement(sumCategories(al, 365));
  const m = incomeStatement(sumCategories(al, 30));
  const last30 = al.finance.daily.slice(-30);
  const pax30 = last30.reduce((a, d) => a + d.pax, 0);
  const seats30 = last30.reduce((a, d) => a + d.seats, 0);
  const cargo30 = last30.reduce((a, d) => a + d.cargoT, 0);
  const days = Math.max(1, Math.min(365, al.finance.daily.length));
  const paxYear = al.finance.daily.slice(-365).reduce((a, d) => a + d.pax, 0) * (365 / days);
  const routes = Object.values(s.routes).filter((r) => r.airlineId === al.id);
  const countries = new Set<string>(); const continents = new Set<string>();
  for (const r of routes) for (const id of [r.a, r.b]) { const c = ap(id)?.country; if (c) { countries.add(c); continents.add(COUNTRIES[c]?.region ?? ''); } }
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === al.id && a.status !== 'delivery').length;
  const airportsOwned = Object.values(s.airports).filter((a) => a.ownerId === al.id).length;
  return {
    id: al.id, name: al.name, isPlayer: al.isPlayer, color: al.colors.primary,
    revenue365: y.revenue, profit365: y.net, revenue30: m.revenue, profit30: m.net, fleet, pax30, paxYear, cargoT30: cargo30,
    routes: routes.length, countries: countries.size, continents: continents.size, reputation: al.reputation.overall, safety: al.reputation.safety,
    punctuality: al.reputation.punctuality, satisfaction: al.reputation.satisfaction, airportsOwned, marketShare: 0,
    influence: 0, equity: balanceSheet(s, al).equity, bankrupt: al.bankrupt, lf: seats30 ? pax30 / seats30 : 0,
  };
}
export function allMetrics(s: GameState): AirlineMetrics[] {
  const list = Object.values(s.airlines).filter((a) => !a.bankrupt || a.isPlayer).map((a) => airlineMetrics(s, a));
  const totalPax = list.reduce((a, m) => a + m.pax30, 0) || 1;
  for (const m of list) {
    m.marketShare = m.pax30 / totalPax;
    m.influence = Math.round(Math.log10(1 + m.revenue365) * 8 + m.fleet * 0.6 + m.countries * 1.5 + m.reputation * 0.4 + m.airportsOwned * 12 + m.marketShare * 100);
  }
  return list;
}
export function regionalShare(s: GameState, region: string): { id: string; name: string; share: number }[] {
  const by: Record<string, number> = {};
  let total = 0;
  for (const r of Object.values(s.routes)) {
    if (COUNTRIES[ap(r.a).country]?.region !== region && COUNTRIES[ap(r.b).country]?.region !== region) continue;
    const st = routeStats(r, 30);
    by[r.airlineId] = (by[r.airlineId] ?? 0) + st.pax; total += st.pax;
  }
  return Object.entries(by).map(([id, v]) => ({ id, name: s.airlines[id]?.name ?? id, share: total ? v / total : 0 })).sort((a, b) => b.share - a.share);
}
