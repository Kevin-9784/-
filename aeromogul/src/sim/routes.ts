/** Routes: creation, closure, economics and the route evaluation used by the planner, advisor and AI. */
import type { AircraftType } from '../data/aircraft';
import { AIRCRAFT_TYPES } from '../data/aircraft';
import type { Aircraft, Airline, CabinConfig, GameState, Route } from './types';
import { ap, airportDist, derived } from './world';
import { acType, defaultCabin, legFeasibility, legPerformance, minTurnaround, totalSeats } from './perf';
import { checkRights } from './regulation';
import { newId } from './rng';
import { bumpNetwork, cargoYieldPerKg, estimateMarketFor, pairWealth, refFare, baseDemand } from './demand';
import { techBonus } from './research';
import { carbonCostPerFuelT } from './regulation';
import { DAY, MIN } from './time';
import { clearFutureFlights } from './flights';
import { salaryOf } from './crew';
import { aircraftMarketValue, leaseQuote, newPrice } from './market';
import { addNews } from './news';
import { fmtM } from './finance';

export function routeKey(a: string, b: string): string { return a < b ? `${a}-${b}` : `${b}-${a}`; }
export function findRoute(s: GameState, airlineId: string, a: string, b: string, kind?: Route['kind']): Route | undefined {
  const k = routeKey(a, b);
  return Object.values(s.routes).find((r) => r.airlineId === airlineId && routeKey(r.a, r.b) === k && (!kind || r.kind === kind));
}

export function createRoute(s: GameState, al: Airline, a: string, b: string, kind: Route['kind'] = 'pax'): Route | string {
  if (a === b) return 'Choose two different airports.';
  if (!ap(a) || !ap(b)) return 'Unknown airport.';
  const existing = findRoute(s, al.id, a, b, kind);
  if (existing) return existing;
  const rights = checkRights(s, al, a, b);
  if (rights.status !== 'ok') return rights.reason;
  const n = Object.values(s.routes).filter((r) => r.airlineId === al.id).length;
  const r: Route = {
    id: newId(s, 'rt'), airlineId: al.id, a, b, distanceKm: Math.round(airportDist(a, b)), kind,
    priceY: 1, priceJ: 1, priceF: 1, priceCargo: 1, pricingMode: al.isPlayer ? 'manual' : 'auto',
    openedAt: s.time, history: [], totals: { pax: 0, rev: 0, cost: 0, flights: 0 }, marketingBoost: 0, aoc: rights.aoc ?? al.homeCountry,
    flightBase: (kind === 'cargo' ? 8000 : 100) + n * 2 + (al.isPlayer ? 0 : 0),
  };
  if (al.personality === 'lowcost') { r.priceY = 0.82; r.priceJ = 0.9; }
  if (al.personality === 'premium') { r.priceY = 1.12; r.priceJ = 1.1; r.priceF = 1.1; }
  s.routes[r.id] = r;
  bumpNetwork(s);
  return r;
}

export function closeRoute(s: GameState, routeId: string): void {
  const r = s.routes[routeId];
  if (!r) return;
  for (const ac of Object.values(s.aircraft)) {
    if (ac.schedule.some((l) => l.routeId === routeId)) {
      ac.schedule = ac.schedule.filter((l) => l.routeId !== routeId);
      clearFutureFlights(s, ac.id);
    }
  }
  delete s.routes[routeId];
  bumpNetwork(s);
  const al = s.airlines[r.airlineId];
  if (al?.isPlayer) addNews(s, 'player', `Route closed: ${r.a}-${r.b}`, `Total result since opening: ${fmtM(r.totals.rev - r.totals.cost)}.`, 1, al.id);
}

export function routeAircraft(s: GameState, routeId: string): Aircraft[] {
  return Object.values(s.aircraft).filter((a) => a.schedule.some((l) => l.routeId === routeId));
}
export function routeWeeklyFreq(s: GameState, routeId: string): number {
  let n = 0;
  for (const ac of Object.values(s.aircraft)) for (const l of ac.schedule) if (l.routeId === routeId) n++;
  return n;
}
export function routeStats(r: Route, days = 30) {
  const h = r.history.slice(-days);
  const pax = h.reduce((a, x) => a + x.pax, 0), cap = h.reduce((a, x) => a + x.cap, 0);
  const rev = h.reduce((a, x) => a + x.rev, 0), cost = h.reduce((a, x) => a + x.cost, 0);
  const flights = h.reduce((a, x) => a + x.flights, 0);
  return { pax, cap, lf: cap ? pax / cap : 0, rev, cost, profit: rev - cost, flights, margin: rev ? (rev - cost) / rev : 0, days: h.length };
}

/* ------------------------------------------------------------------ economics */
export interface FlightEconomics { revenue: number; cost: number; profit: number; fuel: number; fees: number; crew: number; maint: number; ownership: number; other: number; blockMin: number; breakEvenLF: number }
/** Deterministic per-flight economics estimate (one direction) including allocated ownership cost. */
export function flightEconomics(s: GameState, al: Airline, t: AircraftType, cabin: CabinConfig, from: string, to: string, pax: { y: number; j: number; f: number; conn: number }, cargoKg: number, prices = { y: 1, j: 1, f: 1, cargo: 1 }, weeklyBlockH = 70): FlightEconomics {
  const d = airportDist(from, to); const w = pairWealth(from, to);
  const pricing = 1 + techBonus(s, al.id, 'pricing');
  const paxN = pax.y + pax.j + pax.f + pax.conn;
  const ry = refFare(d, 'y', w) * prices.y * pricing;
  const tickets = pax.y * ry + pax.j * refFare(d, 'j', w) * prices.j * pricing + pax.f * refFare(d, 'f', w) * prices.f * pricing + pax.conn * ry * 0.72;
  const anc = paxN * (4 + (al.serviceLevel.baggageFee ? 9 : 0) + (al.serviceLevel.seatFee ? 4 : 0)) * al.serviceLevel.ancillaryFees * (1 + techBonus(s, al.id, 'ancillary')) + (al.loyalty.enabled ? paxN * 1.2 : 0);
  const cargo = cargoKg * cargoYieldPerKg(d) * prices.cargo * (1 + techBonus(s, al.id, 'cargo'));
  const seats = totalSeats(cabin);
  const lfFrac = seats ? paxN / seats : 0.5;
  const perf = legPerformance(s, t, from, to, lfFrac, al.id);
  const blockH = perf.blockMin / 60;
  const fuelPrice = s.world.fuel.price * (s.world.fuel.regional[derived(s, from).region] ?? 1);
  const fuel = t.engineType === 'hydrogen-electric' ? (perf.airMin / 60) * 900 : (perf.fuelKg / 1000) * fuelPrice;
  const carbon = t.engineType === 'hydrogen-electric' ? 0 : (perf.fuelKg / 1000) * carbonCostPerFuelT(s, ap(from).country, al.id, techBonus(s, al.id, 'emissions'));
  const landing = t.mtowT * derived(s, to).landingFeePerT;
  const paxFees = paxN * derived(s, from).paxFee;
  const nav = (d / 100) * Math.sqrt(t.mtowT / 50) * 70 * ((derived(s, from).navFactor + derived(s, to).navFactor) / 2);
  const handlingBase = { turboprop: 500, regional: 800, narrowbody: 1500, widebody: 3800, jumbo: 5800, freighter: 2600, bizjet: 600, supersonic: 3000 }[t.category];
  const handling = handlingBase * (0.5 + 0.5 * derived(s, from).wealth) + cargoKg * 0.12;
  const perY = (0.5 + cabin.catering * 1.2) * (0.4 + blockH * 0.3);
  const catering = (pax.y + pax.conn) * perY + pax.j * perY * 4 + pax.f * perY * 8 + (cabin.wifi ? 60 * blockH : 0) + (cabin.ife - 1) * 15 * blockH;
  const pilots = blockH > 12 ? 4 : blockH > 8 ? 3 : 2;
  const cabinCrew = seats ? Math.max(1, Math.ceil(seats / t.cabinCrewPer)) : 0;
  const crewVar = blockH * (pilots * 60 + cabinCrew * 25);
  // fixed crew salary allocated per block hour (pilots fly ~17 h/week, cabin ~19 h/week)
  const crewFixed = blockH * (pilots * salaryOf(al, 'pilots') / (17 * 4.35) * 1.08 + cabinCrew * salaryOf(al, 'cabin') / (19 * 4.35) * 1.08);
  const maint = 0.6 * t.maintPerHour * blockH + t.maintPerHour * 0.35 * blockH; // line + allocated heavy checks
  const insurance = paxN * 1.5 + (t.priceM * 1e6 * 0.004 / 52) * (blockH / Math.max(10, weeklyBlockH));
  const ownershipMonthly = t.leaseK * 1000 * s.market.leaseRateIndex;
  const ownership = ownershipMonthly / 4.35 * (blockH / Math.max(10, weeklyBlockH));
  const fees = landing + paxFees + nav + handling;
  const revenue = tickets + anc + cargo;
  const distribution = tickets * 0.07 * (al.personality === 'lowcost' ? 0.6 : 1);
  const overhead = blockH * (t.seatsMax + t.freighterPayloadT * 2) * 1.6; // admin, IT, sales offices
  const cost = fuel + carbon + fees + catering + crewVar + crewFixed + maint + insurance + ownership + distribution + overhead;
  const variablePerPax = (paxFees + catering + distribution) / Math.max(1, paxN);
  const avgFare = paxN ? (tickets + anc) / paxN : ry;
  const fixedish = cost - variablePerPax * paxN;
  const breakEvenLF = seats ? Math.min(2, (fixedish - cargo) / Math.max(1, (avgFare - variablePerPax) * seats)) : 0;
  return { revenue, cost, profit: revenue - cost, fuel: fuel + carbon, fees, crew: crewVar + crewFixed, maint, ownership, other: catering + insurance + distribution + overhead, blockMin: perf.blockMin, breakEvenLF };
}

/* ------------------------------------------------------------------ evaluation */
export interface RouteEvaluation {
  from: string; to: string; distanceKm: number; feasible: boolean; issues: string[]; warnings: string[];
  rights: ReturnType<typeof checkRights>;
  typeId: string; roundTripsPerDay: number; weeklyFlights: number;
  demandDaily: number; cargoDemandKgDaily: number;
  paxPerFlight: number; seatsPerFlight: number; lf: number; cargoKgPerFlight: number;
  revenueWeek: number; costWeek: number; profitWeek: number; breakEvenLF: number;
  competitors: number; competitorFreq: number; competitorPrice: number; share: number;
  slotsFrom: number; slotsTo: number; risk: 'low' | 'medium' | 'high'; riskFactors: string[];
  confidence: number; assumptions: string[]; blockMin: number; aircraftNeeded: number; spillDaily: number;
  bestFrequency: number;
}
export function maxRoundTripsPerDay(s: GameState, t: AircraftType, airlineId: string, from: string, to: string): number {
  const perf = legPerformance(s, t, from, to, 0.8, airlineId);
  const turn = minTurnaround(s, t, airlineId);
  const rt = 2 * (perf.blockMin + turn);
  const window = 18 * 60; // practical daily operating window
  return Math.max(0, Math.floor(window / rt));
}

export function evaluateRoute(s: GameState, airlineId: string, from: string, to: string, typeId: string, roundTripsPerDay: number, cabin?: CabinConfig, prices = { y: 1, j: 1, f: 1, cargo: 1 }): RouteEvaluation {
  const al = s.airlines[airlineId];
  const t = AIRCRAFT_TYPES[typeId];
  const c = cabin ?? defaultCabin(t, al.personality === 'lowcost' ? 'lowcost' : al.personality === 'premium' ? 'premium' : 'standard');
  const fz = legFeasibility(s, t, from, to, c, al);
  const fzBack = legFeasibility(s, t, to, from, c, al);
  const rights = checkRights(s, al, from, to);
  const issues = [...fz.issues, ...fzBack.issues.filter((x) => !fz.issues.includes(x))];
  if (rights.status === 'prohibited' || rights.status === 'denied') issues.push(rights.reason);
  const perf = legPerformance(s, t, from, to, 0.8, airlineId);
  const turn = minTurnaround(s, t, airlineId);
  const rtMin = 2 * (perf.blockMin + turn);
  let weeklyFlights: number; let aircraftNeeded: number;
  if (rtMin <= 24 * 60) { weeklyFlights = roundTripsPerDay * 14; aircraftNeeded = Math.max(1, Math.ceil((roundTripsPerDay * rtMin) / (19 * 60))); }
  else { weeklyFlights = Math.max(2, Math.round(roundTripsPerDay * 14)); aircraftNeeded = Math.max(1, Math.ceil((weeklyFlights / 2) * rtMin / (7 * 24 * 60 * 0.92))); }
  const freqWeekDir = weeklyFlights / 2;
  const isCargo = t.category === 'freighter';
  const cargoPerFlight = isCargo ? t.freighterPayloadT * 1000 : t.bellyCargoT * 1000 * 0.6;
  const offer = { freqWeek: freqWeekDir, cabin: c, cargoKgPerFlight: cargoPerFlight, priceY: prices.y, priceJ: prices.j, priceF: prices.f, priceCargo: prices.cargo };
  const out = estimateMarketFor(s, airlineId, from, to, offer);
  const back = estimateMarketFor(s, airlineId, to, from, offer);
  const fpd = Math.max(0.01, freqWeekDir / 7);
  const paxOut = { y: out.paxY / fpd, j: out.paxJ / fpd, f: out.paxF / fpd, conn: Math.min(c.y, out.conn / fpd) };
  const paxBack = { y: back.paxY / fpd, j: back.paxJ / fpd, f: back.paxF / fpd, conn: Math.min(c.y, back.conn / fpd) };
  const seats = totalSeats(c);
  // cap connecting to free seats
  paxOut.conn = Math.max(0, Math.min(paxOut.conn, c.y - paxOut.y)); paxBack.conn = Math.max(0, Math.min(paxBack.conn, c.y - paxBack.y));
  const cargoOut = Math.min(cargoPerFlight, out.cargoKg / fpd), cargoBack = Math.min(cargoPerFlight, back.cargoKg / fpd);
  const weeklyBlockH = (weeklyFlights * perf.blockMin) / 60 / aircraftNeeded;
  const e1 = flightEconomics(s, al, t, c, from, to, paxOut, cargoOut, prices, weeklyBlockH);
  const e2 = flightEconomics(s, al, t, c, to, from, paxBack, cargoBack, prices, weeklyBlockH);
  const revenueWeek = (e1.revenue + e2.revenue) * freqWeekDir;
  const costWeek = (e1.cost + e2.cost) * freqWeekDir;
  const paxPerFlight = (paxOut.y + paxOut.j + paxOut.f + paxOut.conn + paxBack.y + paxBack.j + paxBack.f + paxBack.conn) / 2;
  const lf = seats ? paxPerFlight / seats : (cargoOut + cargoBack) / 2 / Math.max(1, cargoPerFlight);
  const base = baseDemand(s, from, to); const base2 = baseDemand(s, to, from);
  const slotsFrom = slotHeadroom(s, from), slotsTo = slotHeadroom(s, to);
  const riskFactors: string[] = [];
  if (out.competitors >= 2) riskFactors.push(`${out.competitors} competitors already serve this market`);
  if (lf < 0.6) riskFactors.push('Low expected load factor');
  if (e1.breakEvenLF > 0.85) riskFactors.push('High break-even load factor');
  if (rights.status === 'needs_permit' || rights.status === 'pending') riskFactors.push('Traffic rights not yet granted');
  if (slotsFrom < 3 || slotsTo < 3) riskFactors.push('Scarce airport slots');
  if (s.world.events.some((e) => e.scope.country === ap(from).country || e.scope.country === ap(to).country)) riskFactors.push('Active world event affecting this market');
  if (fz.warnings.length) riskFactors.push(...fz.warnings);
  const profitWeek = revenueWeek - costWeek;
  const risk = riskFactors.length >= 3 || profitWeek < 0 ? 'high' : riskFactors.length >= 1 ? 'medium' : 'low';
  const dq = ap(from).dataQuality === 'custom' || ap(to).dataQuality === 'custom' ? 0.15 : 0;
  const confidence = Math.max(0.25, Math.min(0.9, 0.82 - out.competitors * 0.06 - dq - (s.world.events.length > 3 ? 0.05 : 0)));
  // best frequency (simple scan)
  let bestFrequency = roundTripsPerDay;
  return {
    from, to, distanceKm: Math.round(airportDist(from, to)), feasible: issues.length === 0, issues, warnings: fz.warnings, rights,
    typeId, roundTripsPerDay, weeklyFlights, demandDaily: base.total + base2.total, cargoDemandKgDaily: base.cargoKg + base2.cargoKg,
    paxPerFlight, seatsPerFlight: seats, lf, cargoKgPerFlight: (cargoOut + cargoBack) / 2,
    revenueWeek, costWeek, profitWeek, breakEvenLF: (e1.breakEvenLF + e2.breakEvenLF) / 2,
    competitors: out.competitors, competitorFreq: out.competitorFreq, competitorPrice: out.competitorAvgPrice, share: (out.share + back.share) / 2,
    slotsFrom, slotsTo, risk, riskFactors, confidence,
    assumptions: [
      `Fares at ${Math.round(prices.y * 100)}% of the market reference (economy ~$${Math.round(refFare(airportDist(from, to), 'y', pairWealth(from, to)))} one-way)`,
      `Fuel at $${Math.round(s.world.fuel.price)}/t, current economy index ${s.world.economy.global.toFixed(2)}`,
      `Your current reputation (${Math.round(al.reputation.overall)}) and competitor schedules stay unchanged`,
      `Aircraft ownership cost allocated at market lease rates`,
      'Demand values are generated by the game model, not real traffic statistics',
    ],
    blockMin: perf.blockMin, aircraftNeeded, spillDaily: out.spill + back.spill, bestFrequency,
  };
}

/** Recommend the best aircraft types & frequency for a route among candidate types. */
export function recommendForRoute(s: GameState, airlineId: string, from: string, to: string, typeIds: string[]): RouteEvaluation[] {
  const res: RouteEvaluation[] = [];
  for (const id of typeIds) {
    const t = AIRCRAFT_TYPES[id];
    const max = Math.max(1, Math.min(4, maxRoundTripsPerDay(s, t, airlineId, from, to)));
    let best: RouteEvaluation | null = null;
    for (let f = 1; f <= max; f++) {
      const e = evaluateRoute(s, airlineId, from, to, id, f);
      if (!e.feasible) { best = best ?? e; break; }
      if (!best || e.profitWeek / e.aircraftNeeded > best.profitWeek / best.aircraftNeeded) best = e;
    }
    if (best) { best.bestFrequency = best.roundTripsPerDay; res.push(best); }
  }
  return res.sort((a, b) => (b.feasible ? 1 : 0) - (a.feasible ? 1 : 0) || b.profitWeek / b.aircraftNeeded - a.profitWeek / a.aircraftNeeded);
}

/** Free slots per hour at peak (approx), accounting for background traffic and game airlines. */
export function slotHeadroom(s: GameState, airport: string): number {
  const dv = derived(s, airport);
  const usage = slotUsageAt(s, airport);
  return Math.max(0, Math.round(dv.slotsPerHour * (1 - dv.background) - usage));
}
const usageCache = new Map<string, number>();
let usageStamp = -1;
function slotUsageAt(s: GameState, airport: string): number {
  if (usageStamp !== s.counters.lastDay) { usageCache.clear(); usageStamp = s.counters.lastDay; }
  if (usageCache.has(airport)) return usageCache.get(airport)!;
  let n = 0;
  for (const ac of Object.values(s.aircraft)) for (const l of ac.schedule) if (l.from === airport || l.to === airport) n++;
  const perPeakHour = n / 7 / 12; // spread movements over ~12 busy hours
  usageCache.set(airport, perPeakHour);
  return perPeakHour;
}
export function invalidateSlotCache(): void { usageStamp = -1; }

export function fleetCandidates(s: GameState, al: Airline): string[] {
  const own = new Set(Object.values(s.aircraft).filter((a) => a.ownerId === al.id).map((a) => a.typeId));
  return [...own];
}
export { newPrice, leaseQuote, aircraftMarketValue, DAY, MIN, acType };
