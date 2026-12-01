/** Hubs, maintenance bases, airport ownership, airport construction projects and new airport construction. */
import { COUNTRIES } from '../data/countries';
import type { Airline, AirportStatic, ConstructionProject, GameState, InfraKind } from './types';
import { ap, derived, allAirports, makeAirportDyn, rebuildRegistry, hasAirport, category } from './world';
import { chance, newId } from './rng';
import { DAY } from './time';
import { post, fmtM, balanceSheet, takeLoan } from './finance';
import { addNews } from './news';
import { distanceKm } from './geo';
import { techBonus } from './research';
import { bumpNetwork } from './demand';

export function hubSetupCost(s: GameState, airport: string): number { return Math.round(500000 + derived(s, airport).cat * 250000); }
export function hubMonthlyCost(s: GameState, airport: string): number { return Math.round(40000 + derived(s, airport).cat * 30000 * derived(s, airport).wealth); }
export function addHub(s: GameState, al: Airline, airport: string): string | null {
  if (al.hubs.includes(airport)) return 'Already a hub.';
  if (al.hubs.length >= 2 + s.progression.tier && al.isPlayer) return `Hub limit reached for progression tier ${s.progression.tier}.`;
  const c = hubSetupCost(s, airport);
  if (al.cash < c) return `Hub setup costs ${fmtM(c)}.`;
  post(s, al, 'infrastructure', -c, `Hub establishment at ${airport}`);
  al.hubs.push(airport);
  bumpNetwork(s);
  addNews(s, 'player', `New hub: ${ap(airport).name}`, 'Connecting passengers through this hub now receive a schedule-coordination bonus.', 1, al.id);
  return null;
}
export function removeHub(s: GameState, al: Airline, airport: string): string | null {
  if (al.hubs.length <= 1) return 'You must keep at least one hub.';
  al.hubs = al.hubs.filter((h) => h !== airport);
  bumpNetwork(s);
  return null;
}
export function baseCost(s: GameState, airport: string, level: number) { return { setup: Math.round(1.5e6 * level * (0.6 + derived(s, airport).wealth * 0.4)), monthly: Math.round(60000 * level) }; }
export function leaseMaintenanceBase(s: GameState, al: Airline, airport: string): string | null {
  const dyn = s.airports[airport];
  const level = (dyn.bases[al.id] ?? 0) + 1;
  if (level > 3) return 'Maximum hangar level reached.';
  const c = baseCost(s, airport, 1);
  if (al.cash < c.setup) return `Requires ${fmtM(c.setup)}.`;
  post(s, al, 'infrastructure', -c.setup, `Maintenance hangar lease at ${airport} (level ${level})`);
  dyn.bases[al.id] = level;
  return null;
}

/* ------------------------------------------------------------------ ownership */
export function airportPrice(s: GameState, id: string): number {
  const a = ap(id);
  const dyn = s.airports[id];
  return Math.round((40e6 + a.paxM * 55e6 + a.cargoKt * 30000) * (0.6 + 0.4 * (COUNTRIES[a.country]?.wealth ?? 0.6)) * (1 + dyn.terminalLevel * 0.15) / 1e6) * 1e6;
}
export function airportEligibility(s: GameState, al: Airline, id: string): { ok: boolean; reasons: string[]; price: number; approval: number } {
  const reasons: string[] = [];
  const price = airportPrice(s, id);
  const dyn = s.airports[id];
  const a = ap(id);
  if (dyn.ownerId) reasons.push(`Already owned by ${s.airlines[dyn.ownerId]?.name ?? 'another company'}.`);
  if (!s.settings.earlyAirportOwnership && s.progression.tier < 4) reasons.push('Airport acquisition unlocks at progression tier 4 (International carrier).');
  const bs = balanceSheet(s, al);
  if (bs.equity < price * 0.4) reasons.push(`Equity of at least ${fmtM(price * 0.4)} required (you have ${fmtM(bs.equity)}).`);
  if (al.cash < price * 0.3) reasons.push(`At least 30% of the price (${fmtM(price * 0.3)}) must be paid in cash.`);
  const open = COUNTRIES[a.country]?.open ?? 0.5;
  if (open < 0.35) reasons.push('This government does not permit private airport ownership.');
  const approval = Math.max(0.1, Math.min(0.95, open * 0.8 + (al.homeCountry === a.country ? 0.2 : 0) + (al.reputation.overall - 50) / 200));
  return { ok: reasons.length === 0, reasons, price, approval };
}
export function buyAirport(s: GameState, al: Airline, id: string): string | null {
  const el = airportEligibility(s, al, id);
  if (!el.ok) return el.reasons[0];
  if (!chance(s, el.approval)) {
    post(s, al, 'permits', -el.price * 0.002, `Failed acquisition bid for ${id} (advisory fees)`);
    return 'The government rejected your bid. Advisory fees were charged; you may try again later.';
  }
  const loanPart = Math.max(0, el.price - al.cash * 0.9);
  if (loanPart > 0) {
    const l = takeLoan(s, al, loanPart, 180, 'term', `Acquisition financing ${id}`);
    if (typeof l === 'string') return `Financing failed: ${l}`;
  }
  post(s, al, 'infrastructure', -el.price, `Acquisition of ${ap(id).name}`);
  const dyn = s.airports[id];
  dyn.ownerId = al.id; dyn.purchasePrice = el.price; dyn.feeMult = 1; dyn.ownerDiscount = 0;
  addNews(s, 'airport', `${al.name} acquires ${ap(id).name}`, `The ${fmtM(el.price)} deal makes ${al.name} an airport operator.`, 2, al.id);
  return null;
}
export function sellAirport(s: GameState, al: Airline, id: string): string | null {
  const dyn = s.airports[id];
  if (dyn.ownerId !== al.id) return 'You do not own this airport.';
  const value = airportPrice(s, id) * 0.92;
  post(s, al, 'aircraft_sale', value, `Sale of ${ap(id).name}`);
  dyn.ownerId = undefined; dyn.purchasePrice = undefined; dyn.feeMult = 1; dyn.ownerDiscount = 0;
  return null;
}

/** Monthly economics of owned airports (background traffic beyond simulated airlines). */
export function airportMonthly(s: GameState): void {
  for (const dyn of Object.values(s.airports)) {
    if (!dyn.ownerId) continue;
    const owner = s.airlines[dyn.ownerId];
    if (!owner) { dyn.ownerId = undefined; continue; }
    const a = ap(dyn.id); const dv = derived(s, dyn.id);
    const traffic = a.paxM * 0.85 * 1e6 / 12 * Math.pow(dyn.feeMult, -0.3) * (1 + dyn.terminalLevel * 0.12);
    const retail = 6 * (1 + techBonus(s, owner.id, 'airportRev')) * (1 + dyn.loungeLevel * 0.05);
    const revenue = traffic * (dv.paxFee * 0.55 + retail) + a.cargoKt * 1000 / 12 * 0.05 * (1 + dyn.cargoLevel * 0.2);
    const opex = traffic * (dv.paxFee / dyn.feeMult * 0.5 + retail * 0.55) + 150000 * (1 + dyn.terminalLevel + dyn.extraRunways + dyn.groundLevel + dyn.hangarLevel * 0.5);
    post(s, owner, 'airport_income', revenue, `${dyn.id} airport revenues (aeronautical & retail)`);
    post(s, owner, 'infrastructure', -opex, `${dyn.id} airport operating costs`);
    dyn.stats.revenueMonth = revenue; dyn.stats.costMonth = opex;
  }
}

/* ------------------------------------------------------------------ construction */
export const INFRA: Record<Exclude<InfraKind, 'new_airport'>, { label: string; baseCost: number; days: number; needsOwnership: boolean; max: number; describe: string }> = {
  runway_extend: { label: 'Runway extension (+500 m)', baseCost: 60e6, days: 365, needsOwnership: true, max: 4, describe: 'Allows heavier and larger aircraft to take off.' },
  runway_new: { label: 'New runway', baseCost: 420e6, days: 900, needsOwnership: true, max: 2, describe: '+28 slots per hour, fewer congestion delays.' },
  terminal: { label: 'Terminal expansion', baseCost: 260e6, days: 730, needsOwnership: true, max: 5, describe: '+25% passenger capacity, +15% demand attractiveness, more retail.' },
  cargo_terminal: { label: 'Cargo terminal', baseCost: 60e6, days: 365, needsOwnership: true, max: 3, describe: 'Higher cargo handling level and cargo revenue.' },
  hangar: { label: 'Maintenance hangar (MRO)', baseCost: 45e6, days: 300, needsOwnership: true, max: 3, describe: 'Heavy checks in-house: faster and 20% cheaper.' },
  lounge: { label: 'Premium lounge', baseCost: 8e6, days: 90, needsOwnership: false, max: 2, describe: 'Premium passenger satisfaction at this airport.' },
  ground: { label: 'Apron & taxiway upgrade', baseCost: 90e6, days: 540, needsOwnership: true, max: 2, describe: 'Raises the largest aircraft code the airport can handle.' },
  maintenance_base: { label: 'Leased maintenance base', baseCost: 1.5e6, days: 30, needsOwnership: false, max: 3, describe: 'Lease hangar space for your own checks at this airport.' },
};
function levelOf(s: GameState, airport: string, kind: InfraKind, airlineId: string): number {
  const d = s.airports[airport];
  return { runway_extend: d.extraRunwayM / 500, runway_new: d.extraRunways, terminal: d.terminalLevel, cargo_terminal: d.cargoLevel, hangar: d.hangarLevel, lounge: d.loungeLevel, ground: d.groundLevel, maintenance_base: d.bases[airlineId] ?? 0, new_airport: 0 }[kind];
}
export function constructionQuote(s: GameState, airport: string, kind: Exclude<InfraKind, 'new_airport'>) {
  const spec = INFRA[kind];
  const w = derived(s, airport).wealth;
  return { cost: Math.round(spec.baseCost * (0.5 + 0.5 * w) * (1 + levelOf(s, airport, kind, s.playerId) * 0.3)), days: spec.days };
}
export function canConstruct(s: GameState, al: Airline, airport: string, kind: Exclude<InfraKind, 'new_airport'>): string | null {
  const spec = INFRA[kind];
  const dyn = s.airports[airport];
  if (spec.needsOwnership && dyn.ownerId !== al.id) return 'You must own this airport.';
  if (kind === 'lounge' && !al.hubs.includes(airport) && dyn.ownerId !== al.id) return 'Lounges can be built at your hubs or owned airports.';
  if (levelOf(s, airport, kind, al.id) >= spec.max) return 'Maximum level reached.';
  if (s.constructions.some((c) => c.airportId === airport && c.kind === kind)) return 'Already under construction.';
  return null;
}
export function startConstruction(s: GameState, al: Airline, airport: string, kind: Exclude<InfraKind, 'new_airport'>): string | null {
  const why = canConstruct(s, al, airport, kind); if (why) return why;
  const q = constructionQuote(s, airport, kind);
  if (al.cash < q.cost) return `Requires ${fmtM(q.cost)}.`;
  post(s, al, 'infrastructure', -q.cost, `${INFRA[kind].label} at ${airport}`);
  s.constructions.push({ id: newId(s, 'cn'), kind, airportId: airport, startedAt: s.time, completesAt: s.time + q.days * DAY, cost: q.cost, label: INFRA[kind].label, ownerId: al.id });
  return null;
}
export function newAirportQuote(s: GameState, lat: number, lon: number, country: string) {
  const near = allAirports().filter((a) => distanceKm(lat, lon, a.lat, a.lon) < 150);
  const catchment = near.reduce((x, a) => x + a.paxM, 0);
  const paxM = Math.round((0.8 + catchment * 0.12 + (COUNTRIES[country]?.pop ?? 10) * 0.01) * 10) / 10;
  const w = COUNTRIES[country]?.wealth ?? 0.6;
  return { cost: Math.round((900e6 + paxM * 80e6) * (0.5 + 0.5 * w) / 1e6) * 1e6, days: 1095, paxM, nearby: near.map((a) => a.id) };
}
export function buildNewAirport(s: GameState, al: Airline, o: { iata: string; name: string; city: string; country: string; lat: number; lon: number }): string | null {
  if (!s.settings.earlyAirportOwnership && s.progression.tier < 5) return 'Airport construction unlocks at progression tier 5 (Global carrier).';
  const iata = o.iata.toUpperCase();
  if (!/^[A-Z]{3}$/.test(iata)) return 'Choose a 3-letter code.';
  if (hasAirport(iata) || s.constructions.some((c) => c.newAirport?.id === iata)) return 'That code is already in use.';
  if (!COUNTRIES[o.country]) return 'Unknown country.';
  if ((COUNTRIES[o.country]?.open ?? 0) < 0.4) return 'This government does not allow private airport construction.';
  const q = newAirportQuote(s, o.lat, o.lon, o.country);
  if (al.cash < q.cost * 0.3) return `Requires at least 30% of ${fmtM(q.cost)} in cash.`;
  const loanPart = Math.max(0, q.cost - al.cash * 0.9);
  if (loanPart > 0) { const l = takeLoan(s, al, loanPart, 240, 'bond', `Airport construction bonds ${iata}`); if (typeof l === 'string') return l; }
  post(s, al, 'infrastructure', -q.cost, `Construction of new airport ${iata}`);
  const st: AirportStatic = {
    id: iata, icao: 'Z' + iata, name: o.name || `${o.city} International`, city: o.city, country: o.country, lat: o.lat, lon: o.lon, utc: Math.round(o.lon / 15),
    paxM: q.paxM, runwayM: 3500, cargoKt: Math.round(q.paxM * 10), flags: '', custom: true, dataQuality: 'custom',
  };
  s.constructions.push({ id: newId(s, 'cn'), kind: 'new_airport', airportId: iata, startedAt: s.time, completesAt: s.time + q.days * DAY, cost: q.cost, label: `New airport ${iata}`, ownerId: al.id, newAirport: st });
  addNews(s, 'airport', `${al.name} breaks ground on ${st.name}`, `Expected to open in about three years at a cost of ${fmtM(q.cost)}.`, 2, al.id);
  return null;
}
export function constructionDaily(s: GameState): void {
  for (const c of [...s.constructions]) {
    if (s.time < c.completesAt) continue;
    s.constructions = s.constructions.filter((x) => x !== c);
    const owner = s.airlines[c.ownerId];
    if (c.kind === 'new_airport' && c.newAirport) {
      s.customAirports.push(c.newAirport);
      rebuildRegistry(s.customAirports);
      const dyn = makeAirportDyn(c.newAirport.id);
      dyn.ownerId = c.ownerId; dyn.purchasePrice = c.cost;
      s.airports[c.newAirport.id] = dyn;
      addNews(s, 'airport', `${c.newAirport.name} opens`, 'The new airport is operational and available for routes.', 3, c.ownerId);
      continue;
    }
    const d = s.airports[c.airportId];
    switch (c.kind) {
      case 'runway_extend': d.extraRunwayM += 500; break;
      case 'runway_new': d.extraRunways += 1; break;
      case 'terminal': d.terminalLevel += 1; break;
      case 'cargo_terminal': d.cargoLevel += 1; break;
      case 'hangar': d.hangarLevel += 1; break;
      case 'lounge': d.loungeLevel += 1; break;
      case 'ground': d.groundLevel += 1; break;
      case 'maintenance_base': d.bases[c.ownerId] = (d.bases[c.ownerId] ?? 0) + 1; break;
    }
    if (owner?.isPlayer) addNews(s, 'airport', `Completed: ${c.label} at ${c.airportId}`, 'The new infrastructure is now in service.', 2, owner.id);
  }
}
/** Daily fixed costs for hubs and leased bases. */
export function infraDailyCosts(s: GameState, al: Airline): void {
  let hub = 0;
  for (const h of al.hubs) hub += hubMonthlyCost(s, h);
  if (hub) post(s, al, 'airport_fees', -hub / 30.44, 'Hub facilities (gates, offices, crew base)');
  let bases = 0;
  for (const d of Object.values(s.airports)) if (d.bases[al.id]) bases += baseCost(s, d.id, d.bases[al.id]).monthly;
  if (bases) post(s, al, 'infrastructure', -bases / 30.44, 'Leased maintenance bases');
}
export { category };
