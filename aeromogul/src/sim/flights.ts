/**
 * Flight operations: generation from aircraft rotations, status lifecycle, readiness checks, delays,
 * technical failures, diversions, passenger/cargo booking and per-flight revenue & cost accounting.
 * Aircraft never teleport: a flight can only depart if its aircraft is physically at the origin.
 */
import type { Aircraft, Airline, Flight, FlightLogEntry, GameState } from './types';
import { MIN, HOUR, DAY, WEEK, weekStart, dayStart } from './time';
import { acType, legPerformance, legFeasibility, minTurnaround } from './perf';
import { ap, derived, inCurfew, airportDist, allAirports, codeAllows } from './world';
import { chance, gauss, newId, rand, randInt, randRange } from './rng';
import { post } from './finance';
import { refFare, cargoYieldPerKg, pairWealth } from './demand';
import { techBonus } from './research';
import { carbonCostPerFuelT } from './regulation';
import { COUNTRIES } from '../data/countries';
import { addNews } from './news';
import { failureProbability, onFlightCompleted, startRepair } from './maintenance';
import { crewCancelRisk } from './crew';
import { comfortScore } from './perf';
import { distanceKm } from './geo';

export const GEN_HORIZON = 36 * HOUR;
/** Share of ticket revenue spent on sales & distribution (GDS, commissions, payment fees). */
export const DISTRIBUTION_RATE = 0.07;
const LOG_CAP = 1500;

/* ------------------------------------------------------------------ generation */
export function generateFlights(s: GameState): void {
  const until = s.time + GEN_HORIZON;
  for (const ac of Object.values(s.aircraft)) {
    if (ac.status === 'delivery' || ac.status === 'stored' || !ac.schedule.length) { ac.genUntil = Math.max(ac.genUntil, s.time); continue; }
    if (ac.genUntil >= until) continue;
    const al = s.airlines[ac.ownerId];
    if (!al || al.bankrupt) continue;
    const from = Math.max(ac.genUntil, s.time);
    const t = acType(ac);
    for (let ws = weekStart(from); ws <= until; ws += WEEK) {
      for (const leg of ac.schedule) {
        const dep = ws + leg.depWeekMin * MIN;
        if (dep <= from || dep > until) continue;
        const route = leg.routeId ? s.routes[leg.routeId] : null;
        if (route?.suspended) continue;
        const perf = legPerformance(s, ac, leg.from, leg.to, 0.8, al.id);
        const f: Flight = {
          id: newId(s, 'f'), airlineId: ac.ownerId, aircraftId: ac.id, routeId: leg.routeId, legKey: `${ac.id}|${leg.id}|${dep}`,
          flightNo: leg.flightNo, kind: leg.kind === 'cargo' || t.category === 'freighter' ? 'cargo' : 'pax',
          from: leg.from, to: leg.to, plannedTo: leg.to, schedDep: dep, schedArr: dep + perf.blockMin * MIN,
          estDep: dep, estArr: dep + perf.blockMin * MIN, actDep: 0, actArr: 0, offBlock: 0, takeoff: 0, landing: 0,
          status: 'scheduled', delayMin: 0, delayReason: '', pax: { y: 0, j: 0, f: 0 }, connPax: 0, cargoKg: 0, fuelKg: 0,
          revenue: 0, cost: 0, distanceKm: perf.distanceKm, blockMin: perf.blockMin, crew: crewFor(ac, perf.blockMin),
        };
        s.flights[f.id] = f;
      }
    }
    ac.genUntil = until;
  }
}
export function crewFor(ac: Aircraft, blockMin: number): { pilots: number; cabin: number } {
  const pilots = blockMin > 12 * 60 ? 4 : blockMin > 8 * 60 ? 3 : 2;
  const seats = ac.cabin.y + ac.cabin.j + ac.cabin.f;
  const t = acType(ac);
  return { pilots, cabin: seats ? Math.max(1, Math.ceil(seats / t.cabinCrewPer)) : 0 };
}

/** Remove not-yet-started flights of an aircraft (used when its schedule changes). */
export function clearFutureFlights(s: GameState, acId: string): void {
  for (const f of Object.values(s.flights)) {
    if (f.aircraftId === acId && f.status === 'scheduled' && f.kind !== 'charter' && f.kind !== 'ferry') delete s.flights[f.id];
  }
  const ac = s.aircraft[acId];
  if (ac) ac.genUntil = s.time;
}

/* ------------------------------------------------------------------ helpers */
function setDelay(f: Flight, newDep: number, reason: string): void {
  if (newDep <= f.estDep) return;
  const add = Math.round((newDep - f.estDep) / MIN);
  f.estDep = newDep;
  f.estArr = newDep + f.blockMin * MIN;
  f.delayMin = Math.round((f.estDep - f.schedDep) / MIN);
  if (add >= 5) f.delayReason = f.delayReason ? `${f.delayReason}; ${reason}` : reason;
}
export const cancelStats: Record<string, number> = {};
export const cancelStatsBy: Record<string, Record<string, number>> = {};
function cancel(s: GameState, f: Flight, reason: string): void {
  const k = reason.replace(/\(.*\)|[A-Z]{3}|at .*/g, '').trim();
  cancelStats[k] = (cancelStats[k] ?? 0) + 1;
  const by = (cancelStatsBy[f.airlineId] ??= {}); by[k] = (by[k] ?? 0) + 1;
  f.status = 'cancelled';
  f.delayReason = reason;
  const al = s.airlines[f.airlineId];
  const ac = s.aircraft[f.aircraftId];
  // passengers that had booked: refunds processing + care/compensation
  if (f.kind === 'pax' && ac) {
    const est = expectedBookings(s, f, ac);
    const pax = Math.min(ac.cabin.y, est.y + est.conn) + Math.min(ac.cabin.j, est.j) + Math.min(ac.cabin.f, est.f);
    if (pax > 0) {
      const fare = refFare(f.distanceKm, 'y', pairWealth(f.from, f.to));
      const comp = compensationPerPax(f, true);
      post(s, al, 'refunds', -pax * fare * 0.08, `Refund processing & rebooking ${f.flightNo}`, f.id);
      post(s, al, 'compensation', -pax * comp, `Cancellation compensation ${f.flightNo} (${Math.round(pax)} pax)`, f.id);
      al.rolling.complaints += pax * 0.12;
      al.rolling.satisfaction = al.rolling.satisfaction * 0.995 + 20 * 0.005;
    }
  }
  if (f.contractId) failContractFlight(s, f);
  al.stats.cancelled++;
  logFlight(s, f, 'cancelled');
  delete s.flights[f.id];
}
/** Expected compensation per passenger (statutory amount × typical claim rate). */
function compensationPerPax(f: Flight, cancelled: boolean): number {
  return compensationStatutory(f, cancelled) * (cancelled ? 0.4 : 0.35);
}
function compensationStatutory(f: Flight, cancelled: boolean): number {
  const eu = COUNTRIES[ap(f.from).country]?.bloc === 'EU' || ap(f.from).country === 'GB';
  if (eu) return f.distanceKm < 1500 ? 250 * 1.08 : f.distanceKm < 3500 ? 400 * 1.08 : 600 * 1.08;
  return cancelled ? 60 : 30;
}
function logFlight(s: GameState, f: Flight, status: FlightLogEntry['status']): void {
  const ac = s.aircraft[f.aircraftId];
  const seats = ac ? ac.cabin.y + ac.cabin.j + ac.cabin.f : 0;
  const entry: FlightLogEntry = {
    id: f.id, airlineId: f.airlineId, flightNo: f.flightNo, from: f.from, to: f.to, aircraftId: f.aircraftId,
    dep: f.actDep || f.estDep, arr: f.actArr || f.estArr, status, delayMin: f.delayMin, delayReason: f.delayReason,
    pax: f.pax.y + f.pax.j + f.pax.f + f.connPax, seats, cargoKg: Math.round(f.cargoKg), revenue: Math.round(f.revenue), cost: Math.round(f.cost), kind: f.kind,
  };
  if (f.airlineId === s.playerId) {
    s.flightLog.push(entry);
    if (s.flightLog.length > LOG_CAP) s.flightLog.splice(0, s.flightLog.length - LOG_CAP);
  }
  dayCounters(s, f.airlineId).push(entry);
}
// per-airline daily counters (not saved; rebuilt each day)
const dayBuckets = new Map<string, FlightLogEntry[]>();
export function dayCounters(s: GameState, airlineId: string): FlightLogEntry[] {
  let b = dayBuckets.get(airlineId);
  if (!b) { b = []; dayBuckets.set(airlineId, b); }
  return b;
}
export function takeDayCounters(airlineId: string): FlightLogEntry[] {
  const b = dayBuckets.get(airlineId) ?? [];
  dayBuckets.delete(airlineId);
  return b;
}
export function resetDayCounters(): void { dayBuckets.clear(); }

/* ------------------------------------------------------------------ booking */
const DOW = [1.05, 0.9, 0.92, 1.02, 1.12, 0.92, 1.07];
function todFactor(localMin: number): number {
  const h = localMin / 60;
  if (h < 5) return 0.55; if (h < 7) return 0.9; if (h < 10) return 1.12; if (h < 16) return 0.95; if (h < 20) return 1.1; return 0.85;
}
export function expectedBookings(s: GameState, f: Flight, ac: Aircraft) {
  const e = s.marketCache[`${f.airlineId}|${f.from}|${f.plannedTo}`];
  if (!e || f.kind !== 'pax') return { y: 0, j: 0, f: 0, conn: 0, cargo: e ? e.cargoKg / Math.max(0.01, e.flightsPerDay) : 0 };
  const dow = DOW[new Date(f.schedDep).getUTCDay() === 0 ? 6 : new Date(f.schedDep).getUTCDay() - 1];
  const lm = ((Math.floor(f.schedDep / MIN) + Math.round(ap(f.from).utc * 60)) % 1440 + 1440) % 1440;
  const k = dow * todFactor(lm) / Math.max(0.05, e.flightsPerDay);
  return { y: e.y * k, j: e.j * k, f: e.f * k, conn: e.conn * k, cargo: e.cargoKg / Math.max(0.01, e.flightsPerDay) };
}
function bookFlight(s: GameState, f: Flight, ac: Aircraft): void {
  const t = acType(ac);
  const cargoCap = t.category === 'freighter' ? t.freighterPayloadT * 1000 : t.bellyCargoT * 1000 * 0.6;
  if (f.kind === 'charter') {
    const c = s.contracts.find((x) => x.id === f.contractId);
    const seats = ac.cabin.y + ac.cabin.j + ac.cabin.f;
    if (c && c.seats > 0) f.pax = { y: Math.min(c.seats, seats), j: 0, f: 0 };
    if (c && c.cargoT > 0) f.cargoKg = Math.min(cargoCap, c.cargoT * 1000);
    return;
  }
  if (f.kind === 'ferry') return;
  const ex = expectedBookings(s, f, ac);
  const noise = () => Math.max(0.3, 1 + gauss(s) * 0.1);
  if (f.kind === 'pax') {
    f.pax.f = Math.min(ac.cabin.f, Math.round(ex.f * noise()));
    f.pax.j = Math.min(ac.cabin.j, Math.round(ex.j * noise()));
    // business travellers upgrade/downgrade spill between cabins
    const jOverflow = Math.max(0, ex.j * 1 - ac.cabin.j);
    f.pax.y = Math.min(ac.cabin.y, Math.round(ex.y * noise() + jOverflow * 0.6));
    const free = ac.cabin.y - f.pax.y;
    f.connPax = Math.max(0, Math.min(free, Math.round(ex.conn * noise())));
  }
  f.cargoKg = Math.round(Math.min(cargoCap, ex.cargo * noise()));
}

/* ------------------------------------------------------------------ readiness */
function spareAircraft(s: GameState, f: Flight, original: Aircraft): Aircraft | null {
  const t0 = acType(original);
  for (const ac of Object.values(s.aircraft)) {
    if (ac.id === original.id || ac.ownerId !== f.airlineId || ac.status !== 'active' || ac.location !== f.from || ac.currentFlightId) continue;
    if (ac.readyAt > f.estDep + 30 * MIN) continue;
    const t = acType(ac);
    if ((t.category === 'freighter') !== (t0.category === 'freighter')) continue;
    if (t.seatsMax > 0 && (ac.cabin.y + ac.cabin.j + ac.cabin.f) < (original.cabin.y + original.cabin.j + original.cabin.f) * 0.6) continue;
    if (!legFeasibility(s, t, f.from, f.to, ac.cabin, s.airlines[f.airlineId]).ok) continue;
    const busy = Object.values(s.flights).some((x) => x.aircraftId === ac.id && x.status !== 'scheduled' ? true : x.aircraftId === ac.id && x.estDep < f.estArr + 2 * HOUR && x.estDep > s.time - HOUR);
    if (busy) continue;
    return ac;
  }
  return null;
}

/** Final checks ~45 minutes before departure. Returns false if the flight was cancelled. */
function prepare(s: GameState, f: Flight): boolean {
  const al = s.airlines[f.airlineId];
  let ac = s.aircraft[f.aircraftId];
  if (!al || al.bankrupt || !ac) { if (al && ac) cancel(s, f, 'Airline ceased operations'); else delete s.flights[f.id]; return false; }
  if (s.gameOver && al.isPlayer) { cancel(s, f, 'Operations suspended'); return false; }
  const maxDelay = 6 * HOUR;
  // strikes
  if (al.staff.strikeUntil > f.estDep) { cancel(s, f, 'Industrial action (staff strike)'); return false; }
  for (const id of [f.from, f.to]) {
    const dyn = s.airports[id];
    if (dyn.strikeUntil > f.estDep) { cancel(s, f, `Strike at ${id}`); return false; }
    if (dyn.closedUntil > f.estDep) {
      if (dyn.closedUntil - f.estDep < 8 * HOUR) setDelay(f, dyn.closedUntil + 15 * MIN, `${id} closed (${dyn.closedReason ?? 'closure'})`);
      else { cancel(s, f, `${id} closed: ${dyn.closedReason ?? 'airport closure'}`); return false; }
    }
  }
  // grounding events (type-specific)
  if (s.world.events.some((e) => e.effects.grounding && e.scope.aircraftType === ac.typeId)) { cancel(s, f, `${acType(ac).model} fleet grounded by regulator`); return false; }
  // aircraft availability
  if (ac.status === 'maintenance' || ac.status === 'aog') {
    const until = ac.maintenance?.until ?? ac.readyAt;
    if (until - f.estDep < 3 * HOUR && ac.location === f.from) setDelay(f, until + 20 * MIN, ac.status === 'aog' ? 'Technical (AOG repair)' : 'Maintenance overrun');
    else {
      const spare = spareAircraft(s, f, ac);
      if (spare) { f.aircraftId = spare.id; ac = spare; f.delayReason = 'Aircraft swap'; }
      else { cancel(s, f, ac.status === 'aog' ? 'Aircraft on ground (technical)' : 'Aircraft in scheduled maintenance'); return false; }
    }
  }
  if (ac.currentFlightId && ac.currentFlightId !== f.id) {
    const prev = s.flights[ac.currentFlightId];
    if (prev) {
      const turn = minTurnaround(s, acType(ac), al.id);
      if (prev.plannedTo !== f.from && prev.to !== f.from) { cancel(s, f, 'Aircraft out of position (inbound diverted)'); return false; }
      setDelay(f, prev.estArr + turn * MIN, 'Late inbound aircraft');
    }
  } else if (ac.location !== f.from) {
    const spare = spareAircraft(s, f, ac);
    if (spare) { f.aircraftId = spare.id; ac = spare; f.delayReason = 'Aircraft swap'; }
    else {
      cancel(s, f, `Aircraft out of position (at ${ac.location ?? 'en route'})`);
      if (s.settings.autoFerry || !al.isPlayer) repositionIfNeeded(s, ac);
      return false;
    }
  } else if (ac.readyAt > f.estDep) {
    setDelay(f, ac.readyAt, 'Turnaround');
  }
  if (f.estDep - f.schedDep > maxDelay) { cancel(s, f, `Excessive delay (${f.delayReason || 'operational'})`); return false; }
  // curfew at origin / destination
  if (inCurfew(s, f.from, f.estDep) && !inCurfew(s, f.from, f.schedDep)) { cancel(s, f, `Delay pushed departure into ${f.from} night curfew`); return false; }
  if (inCurfew(s, f.to, f.estArr) && !inCurfew(s, f.to, f.schedArr)) { cancel(s, f, `Delay would breach ${f.to} night curfew`); return false; }
  // crew
  const crewRisk = crewCancelRisk(s, al, ac);
  if (crewRisk > 0 && chance(s, crewRisk)) {
    if (chance(s, 0.5)) { cancel(s, f, 'Crew shortage / duty time limits'); return false; }
    setDelay(f, f.estDep + randInt(s, 30, 150) * MIN, 'Crew availability');
  }
  // weather & congestion at origin
  const w = s.airports[f.from].weather;
  if (w.severity > 0.3 && chance(s, w.severity * 0.45)) {
    if (w.severity > 0.88 && chance(s, (w.severity - 0.85) * 3)) { cancel(s, f, `Severe weather at ${f.from} (${w.cond})`); return false; }
    setDelay(f, f.estDep + Math.round(w.severity * randRange(s, 20, 140)) * MIN, `Weather at ${f.from}`);
  }
  const dv = derived(s, f.from);
  const delayRed = techBonus(s, al.id, 'delay');
  if (chance(s, dv.background * 0.12 * (1 - delayRed))) setDelay(f, f.estDep + randInt(s, 5, 35) * MIN, 'ATC / airport congestion');
  const groundCov = al.coverage.ground ?? 1;
  if (groundCov < 0.95 && chance(s, (1 - groundCov) * 1.5)) setDelay(f, f.estDep + randInt(s, 10, 60) * MIN, 'Ground handling staff shortage');
  // technical
  const pf = failureProbability(s, ac);
  if (chance(s, pf)) {
    al.rolling.techIncidents += 1;
    if (chance(s, 0.16)) {
      startRepair(s, ac, randInt(s, 10, 60));
      const spare = spareAircraft(s, f, ac);
      if (spare) { f.aircraftId = spare.id; ac = spare; setDelay(f, f.estDep + 45 * MIN, 'Technical fault - aircraft swap'); }
      else {
        cancel(s, f, 'Technical fault (aircraft on ground)');
        if (al.isPlayer) addNews(s, 'emergency', `AOG: ${s.aircraft[f.aircraftId]?.registration ?? ''} grounded at ${f.from}`, `A technical fault grounded the aircraft before flight ${f.flightNo}. Repairs underway.`, 2, al.id, `aircraft:${f.aircraftId}`);
        return false;
      }
    } else setDelay(f, f.estDep + randInt(s, 25, 150) * MIN, 'Technical (minor defect)');
  }
  if (f.estDep - f.schedDep > maxDelay) { cancel(s, f, `Excessive delay (${f.delayReason})`); return false; }
  bookFlight(s, f, ac);
  const loadFrac = Math.min(1, (f.pax.y + f.pax.j + f.pax.f + f.connPax) / Math.max(1, ac.cabin.y + ac.cabin.j + ac.cabin.f)) * 0.7 + 0.3 * Math.min(1, f.cargoKg / Math.max(1, acType(ac).freighterPayloadT * 1000 || acType(ac).bellyCargoT * 1000 || 1));
  const perf = legPerformance(s, ac, f.from, f.to, loadFrac, al.id);
  f.fuelKg = perf.fuelKg;
  f.status = f.delayMin >= 15 ? 'delayed' : 'boarding';
  return true;
}

/**
 * After an out-of-position cancellation, decide whether a positioning flight is needed. If the aircraft's
 * next scheduled departure (within ~30 h) is from where it already is, the rotation resynchronises by itself.
 */
export function repositionIfNeeded(s: GameState, ac: Aircraft): void {
  if (!ac.location || ac.currentFlightId) return;
  const upcoming = Object.values(s.flights).filter((x) => x.aircraftId === ac.id && x.status === 'scheduled' && x.estDep > s.time).sort((a, b) => a.estDep - b.estDep);
  if (!upcoming.length) return;
  if (upcoming.some((x) => x.from === ac.location && x.estDep < s.time + 30 * HOUR)) return;
  scheduleFerry(s, ac, upcoming[0].from);
}
export function scheduleFerry(s: GameState, ac: Aircraft, to: string): Flight | null {
  if (!ac.location || ac.location === to || ac.status !== 'active') return null;
  if (Object.values(s.flights).some((x) => x.aircraftId === ac.id && x.kind === 'ferry')) return null;
  const al = s.airlines[ac.ownerId];
  const t = acType(ac);
  if (!legFeasibility(s, t, ac.location, to, ac.cabin, al).ok) return null;
  const perf = legPerformance(s, ac, ac.location, to, 0.1, al.id);
  const dep = Math.max(s.time + 50 * MIN, ac.readyAt);
  const f: Flight = {
    id: newId(s, 'f'), airlineId: ac.ownerId, aircraftId: ac.id, routeId: null, legKey: `ferry|${ac.id}|${dep}`, flightNo: `${al.iata}9${randInt(s, 100, 999)}`,
    kind: 'ferry', from: ac.location, to, plannedTo: to, schedDep: dep, schedArr: dep + perf.blockMin * MIN, estDep: dep, estArr: dep + perf.blockMin * MIN,
    actDep: 0, actArr: 0, offBlock: 0, takeoff: 0, landing: 0, status: 'scheduled', delayMin: 0, delayReason: 'Positioning flight', pax: { y: 0, j: 0, f: 0 },
    connPax: 0, cargoKg: 0, fuelKg: 0, revenue: 0, cost: 0, distanceKm: perf.distanceKm, blockMin: perf.blockMin, crew: { pilots: 2, cabin: 0 },
  };
  s.flights[f.id] = f;
  return f;
}

/* ------------------------------------------------------------------ in-flight */
function nearestDiversion(s: GameState, f: Flight, ac: Aircraft, near: string): string | null {
  const t = acType(ac);
  const N = ap(near);
  let best: string | null = null; let bestD = Infinity;
  for (const a of allAirports()) {
    if (a.id === near || a.id === f.from) continue;
    const d = distanceKm(N.lat, N.lon, a.lat, a.lon);
    if (d > 700 || d >= bestD) continue;
    const dv = derived(s, a.id);
    if (dv.longestRunwayM < t.landingM * 1.1 || !codeAllows(dv.maxCode, t.code)) continue;
    if (s.airports[a.id].closedUntil > s.time || s.airports[a.id].weather.severity > 0.7) continue;
    best = a.id; bestD = d;
  }
  return best;
}
function depart(s: GameState, f: Flight): void {
  const ac = s.aircraft[f.aircraftId];
  if (!ac) { delete s.flights[f.id]; return; }
  const perf = legPerformance(s, ac, f.from, f.to, 0.8, f.airlineId);
  f.actDep = s.time; f.offBlock = s.time;
  f.takeoff = s.time + perf.taxiOut * MIN;
  const destW = s.airports[f.to].weather;
  const holding = destW.severity > 0.5 ? destW.severity * randRange(s, 5, 30) : 0;
  f.landing = f.takeoff + (perf.airMin + holding) * MIN;
  f.estArr = f.landing + perf.taxiIn * MIN;
  f.status = 'taxiing';
  ac.currentFlightId = f.id; ac.location = null;
  s.airports[f.from].stats.movementsToday++;
  // diversion decision (destination weather / closure / in-flight emergency)
  const al = s.airlines[f.airlineId];
  const severe = destW.severity > 0.9 && (destW.cond === 'storm' || destW.cond === 'fog' || destW.cond === 'snow') && chance(s, 0.3);
  const closed = s.airports[f.to].closedUntil > f.landing;
  const emergency = chance(s, 0.00015 * s.settings.failureRateMult * (1 + (100 - ac.condition) / 50));
  if (severe || closed || emergency) {
    const alt = nearestDiversion(s, f, ac, f.to);
    if (alt) {
      f.diverted = alt; f.to = alt;
      const p2 = legPerformance(s, ac, f.from, alt, 0.8, f.airlineId);
      f.landing = f.takeoff + (p2.airMin + 25) * MIN; f.estArr = f.landing + p2.taxiIn * MIN;
      f.distanceKm = p2.distanceKm;
      if (emergency) {
        f.emergency = 'Technical emergency - precautionary diversion';
        f.status = 'emergency';
        al.reputation.safety = Math.max(0, al.reputation.safety - 1.5);
        startRepair(s, ac, randInt(s, 12, 48), alt);
        if (al.isPlayer) addNews(s, 'emergency', `Emergency diversion: ${f.flightNo}`, `${f.flightNo} declared an emergency and is diverting to ${alt}. All passengers safe; aircraft requires inspection.`, 3, al.id, `flight:${f.id}`);
      } else if (al.isPlayer) addNews(s, 'airline', `${f.flightNo} diverting to ${alt}`, `${closed ? 'Destination closed' : `Severe ${destW.cond} at ${f.plannedTo}`}. Passengers will be bussed or rebooked.`, 1, al.id, `flight:${f.id}`);
    }
  }
}
function updatePhase(f: Flight, now: number): void {
  if (now < f.takeoff) { f.status = 'taxiing'; return; }
  if (now >= f.landing) { f.status = 'arriving'; return; }
  if (f.status === 'emergency') return;
  const p = (now - f.takeoff) / Math.max(1, f.landing - f.takeoff);
  f.status = p < 0.1 ? 'airborne' : p < 0.82 ? 'cruising' : p < 0.94 ? 'descending' : 'approaching';
}

/* ------------------------------------------------------------------ completion & accounting */
function fuelPriceAt(s: GameState, airport: string): number {
  const reg = derived(s, airport).region;
  return s.world.fuel.price * (s.world.fuel.regional[reg] ?? 1);
}
export function hedgedFraction(al: Airline, t: number): { pct: number; price: number } {
  let raw = 0, wsum = 0;
  for (const h of al.hedges) if (t >= h.startAt && t < h.endAt) { raw += h.pct; wsum += h.pct * h.price; }
  return { pct: Math.min(1, raw), price: raw > 0 ? wsum / raw : 0 };
}
function complete(s: GameState, f: Flight): void {
  const ac = s.aircraft[f.aircraftId];
  const al = s.airlines[f.airlineId];
  if (!ac || !al) { delete s.flights[f.id]; return; }
  const t = acType(ac);
  f.actArr = s.time; f.status = 'completed';
  ac.location = f.to; ac.currentFlightId = null; ac.lastArrival = s.time;
  ac.readyAt = s.time + minTurnaround(s, t, al.id) * MIN;
  const blockH = (f.actArr - f.actDep) / HOUR;
  const airH = (f.landing - f.takeoff) / HOUR;
  const wealth = pairWealth(f.from, f.plannedTo);
  const dist = airportDist(f.from, f.plannedTo);
  const cb: Record<string, number> = {};
  // ---------- revenue
  let rev = 0;
  const route = f.routeId ? s.routes[f.routeId] : undefined;
  const pricing = 1 + techBonus(s, al.id, 'pricing');
  if (f.kind === 'pax') {
    const ry = refFare(dist, 'y', wealth) * (route?.priceY ?? 1) * pricing;
    const rj = refFare(dist, 'j', wealth) * (route?.priceJ ?? 1) * pricing;
    const rf = refFare(dist, 'f', wealth) * (route?.priceF ?? 1) * pricing;
    const tickets = f.pax.y * ry + f.pax.j * rj + f.pax.f * rf + f.connPax * ry * 0.72;
    post(s, al, 'ticket', tickets, `${f.flightNo} ${f.from}-${f.plannedTo} tickets`, f.id); rev += tickets; cb.tickets = tickets;
    const distCost = tickets * DISTRIBUTION_RATE * (al.personality === 'lowcost' ? 0.6 : 1);
    post(s, al, 'distribution', -distCost, `${f.flightNo} distribution, GDS & payment fees`, f.id); cb.distribution = distCost;
    const paxN = f.pax.y + f.pax.j + f.pax.f + f.connPax;
    const anc = paxN * (4 + (al.serviceLevel.baggageFee ? 9 : 0) + (al.serviceLevel.seatFee ? 4 : 0)) * al.serviceLevel.ancillaryFees * (1 + techBonus(s, al.id, 'ancillary'));
    post(s, al, 'ancillary', anc, `${f.flightNo} ancillaries`, f.id); rev += anc; cb.ancillary = anc;
    if (al.loyalty.enabled) { const l = paxN * 1.2; post(s, al, 'loyalty', l, `${f.flightNo} loyalty partner revenue`, f.id); rev += l; }
  }
  if (f.kind === 'charter') {
    const c = s.contracts.find((x) => x.id === f.contractId);
    if (c && c.status === 'accepted') {
      post(s, al, 'charter', c.payment, `Charter contract: ${c.title}`, c.id); rev += c.payment; c.status = 'completed';
      al.reputation.service = Math.min(100, al.reputation.service + 0.5);
      if (al.isPlayer) addNews(s, 'player', `Charter completed: ${c.title}`, `Payment of $${Math.round(c.payment).toLocaleString()} received.`, 1, al.id);
    }
  }
  if (f.cargoKg > 0 && f.kind !== 'charter') {
    const cy = cargoYieldPerKg(dist) * (route?.priceCargo ?? 1) * (1 + techBonus(s, al.id, 'cargo'));
    const cargoRev = f.cargoKg * cy;
    post(s, al, 'cargo', cargoRev, `${f.flightNo} cargo ${Math.round(f.cargoKg / 100) / 10} t`, f.id); rev += cargoRev; cb.cargo = cargoRev;
    progressCargoContracts(s, al, f);
  }
  if (f.diverted) {
    // passengers to destination by bus/rebooking, compensation
    const paxN = f.pax.y + f.pax.j + f.pax.f + f.connPax;
    const c = paxN * 120;
    post(s, al, 'compensation', -c, `${f.flightNo} diversion care & ground transport`, f.id); cb.compensation = (cb.compensation ?? 0) + c;
  }
  // ---------- costs
  const fuelT = f.fuelKg / 1000;
  const spot = fuelPriceAt(s, f.from);
  let fuelCost = fuelT * spot;
  if (t.engineType === 'hydrogen-electric') fuelCost = airH * 900; // energy cost model for fictional hydrogen aircraft
  post(s, al, 'fuel', -fuelCost, `${f.flightNo} fuel ${fuelT.toFixed(1)} t @ $${spot.toFixed(0)}/t`, f.id); cb.fuel = fuelCost;
  const hedge = hedgedFraction(al, s.time);
  if (hedge.pct > 0 && t.engineType !== 'hydrogen-electric') {
    const settle = fuelT * hedge.pct * (spot - hedge.price);
    post(s, al, settle >= 0 ? 'hedge_gain' : 'hedge_loss', settle, `${f.flightNo} fuel hedge settlement`, f.id); cb.hedge = -settle;
  }
  const destDyn = s.airports[f.to];
  const ownDisc = destDyn.ownerId === al.id ? 1 - destDyn.ownerDiscount : 1;
  const noiseMult = t.noise !== 14 && derived(s, f.to).curfew && ap(f.to).flags.includes('Q') ? 1.3 : 1;
  const landing = t.mtowT * derived(s, f.to).landingFeePerT * noiseMult * ownDisc;
  post(s, al, 'landing_fees', -landing, `${f.flightNo} landing fee ${f.to}`, f.id); cb.landing = landing;
  payAirportOwner(s, f.to, landing, al.id);
  const paxDep = f.pax.y + f.pax.j + f.pax.f + f.connPax;
  if (paxDep > 0) {
    const origDyn = s.airports[f.from];
    const pf = paxDep * derived(s, f.from).paxFee * (origDyn.ownerId === al.id ? 1 - origDyn.ownerDiscount : 1);
    post(s, al, 'airport_fees', -pf, `${f.flightNo} passenger charges ${f.from}`, f.id); cb.paxFees = pf;
    payAirportOwner(s, f.from, pf, al.id);
  }
  const nav = (dist / 100) * Math.sqrt(t.mtowT / 50) * 70 * ((derived(s, f.from).navFactor + derived(s, f.to).navFactor) / 2);
  post(s, al, 'navigation', -nav, `${f.flightNo} air navigation charges`, f.id); cb.navigation = nav;
  const handlingBase = { turboprop: 500, regional: 800, narrowbody: 1500, widebody: 3800, jumbo: 5800, freighter: 2600, bizjet: 600, supersonic: 3000 }[t.category];
  const handling = handlingBase * (0.5 + 0.5 * derived(s, f.from).wealth) + f.cargoKg * 0.12;
  post(s, al, 'handling', -handling, `${f.flightNo} ground handling`, f.id); cb.handling = handling;
  if (f.kind === 'pax' || f.kind === 'charter') {
    const cat = ac.cabin.catering;
    const perY = (0.5 + cat * 1.2) * (0.4 + blockH * 0.3);
    const catering = (f.pax.y + f.connPax) * perY + f.pax.j * perY * 4 + f.pax.f * perY * 8 + (ac.cabin.wifi ? 60 * blockH : 0) + (ac.cabin.ife - 1) * 15 * blockH;
    post(s, al, 'catering', -catering, `${f.flightNo} catering & onboard service`, f.id); cb.catering = catering;
  }
  const crewVar = blockH * (f.crew.pilots * 60 + f.crew.cabin * 25);
  post(s, al, 'salaries', -crewVar, `${f.flightNo} crew flight pay & per diem`, f.id); cb.crew = crewVar;
  const ageY = (s.time - ac.builtAt) / (365.25 * DAY);
  const maint = 0.6 * t.maintPerHour * blockH * (1 + 0.025 * ageY) * (1 + (100 - ac.condition) / 200) * (1 - techBonus(s, al.id, 'maint'));
  post(s, al, 'maintenance', -maint, `${f.flightNo} line maintenance & parts reserve`, f.id); cb.maintenance = maint;
  const ins = paxDep * 1.5;
  if (ins) { post(s, al, 'insurance', -ins, `${f.flightNo} passenger liability insurance`, f.id); cb.insurance = ins; }
  const carbon = t.engineType === 'hydrogen-electric' ? 0 : fuelT * carbonCostPerFuelT(s, ap(f.from).country, al.id, techBonus(s, al.id, 'emissions'));
  if (carbon > 0) { post(s, al, 'emissions', -carbon, `${f.flightNo} emissions allowances`, f.id); cb.emissions = carbon; }
  // delay compensation
  const arrDelay = Math.round((f.actArr - f.schedArr) / MIN);
  if (arrDelay >= 180 && paxDep > 0) {
    const c = paxDep * compensationPerPax(f, false);
    post(s, al, 'compensation', -c, `${f.flightNo} delay compensation (${arrDelay} min)`, f.id); cb.compensation = (cb.compensation ?? 0) + c;
  } else if (arrDelay >= 120 && paxDep > 0) {
    const c = paxDep * 15;
    post(s, al, 'compensation', -c, `${f.flightNo} meal vouchers`, f.id); cb.compensation = (cb.compensation ?? 0) + c;
  }
  // missed connections: connecting passengers on a late inbound
  if (arrDelay > 50 && f.connPax > 0) {
    const missed = Math.round(f.connPax * Math.min(0.9, (arrDelay - 50) / 120));
    if (missed > 0) {
      const c = missed * 140;
      post(s, al, 'compensation', -c, `${f.flightNo} ${missed} missed connections (rebooking & hotels)`, f.id); cb.compensation = (cb.compensation ?? 0) + c;
      al.rolling.complaints += missed * 0.3;
    }
  }
  const cost = Object.entries(cb).filter(([k]) => !['tickets', 'ancillary', 'cargo'].includes(k)).reduce((a, [, v]) => a + v, 0);
  f.revenue = rev; f.cost = cost; f.costBreakdown = cb;
  // ---------- stats
  ac.flightHours += blockH; ac.cycles += 1; ac.hoursSinceA += blockH; ac.hoursSinceB += blockH;
  ac.stats30.revenue += rev; ac.stats30.cost += cost; ac.stats30.flights += 1; ac.stats30.hours += blockH;
  ac.totals.revenue += rev; ac.totals.cost += cost; ac.totals.flights += 1;
  if (f.delayMin >= 15) ac.stats30.delays += 1;
  const onTime = arrDelay < 15;
  al.stats.flightsTotal++; al.stats.paxTotal += paxDep; al.stats.cargoTotalT += f.cargoKg / 1000; al.stats.revenueTotal += rev;
  if (onTime) al.stats.onTime++; else al.stats.delayed++;
  if (f.kind === 'pax' && paxDep > 0) updateSatisfaction(s, al, f, ac, arrDelay);
  if (route) {
    const day = dayStart(s.time);
    let h = route.history[route.history.length - 1];
    if (!h || h.d !== day) { h = { d: day, pax: 0, cap: 0, rev: 0, cost: 0, flights: 0, cargoKg: 0 }; route.history.push(h); if (route.history.length > 120) route.history.shift(); }
    h.pax += paxDep; h.cap += ac.cabin.y + ac.cabin.j + ac.cabin.f; h.rev += rev; h.cost += cost; h.flights++; h.cargoKg += f.cargoKg;
    route.totals.pax += paxDep; route.totals.rev += rev; route.totals.cost += cost; route.totals.flights++;
  }
  s.airports[f.to].stats.movementsToday++;
  s.airports[f.to].stats.paxToday += paxDep;
  logFlight(s, f, f.diverted ? 'diverted' : 'completed');
  delete s.flights[f.id];
  onFlightCompleted(s, ac, f);
  // after a diversion, reposition to the planned destination
  if (f.diverted && f.plannedTo !== f.to) scheduleFerry(s, ac, f.plannedTo);
}
function payAirportOwner(s: GameState, airport: string, amount: number, payer: string): void {
  const dyn = s.airports[airport];
  if (!dyn.ownerId || dyn.ownerId === payer) return;
  const owner = s.airlines[dyn.ownerId];
  if (!owner) return;
  post(s, owner, 'airport_income', amount, `Fees from ${s.airlines[payer]?.name ?? 'airline'} at ${airport}`);
}
function updateSatisfaction(s: GameState, al: Airline, f: Flight, ac: Aircraft, arrDelay: number): void {
  const paxN = f.pax.y + f.pax.j + f.pax.f + f.connPax;
  const comfort = (comfortScore(ac.cabin, 'y') * (f.pax.y + f.connPax) + comfortScore(ac.cabin, 'j') * f.pax.j + comfortScore(ac.cabin, 'f') * f.pax.f) / Math.max(1, paxN);
  const route = f.routeId ? s.routes[f.routeId] : undefined;
  const price = route ? (route.priceY * (f.pax.y + f.connPax) + route.priceJ * f.pax.j + route.priceF * f.pax.f) / Math.max(1, paxN) : 1;
  const crewMorale = al.staff.cabin.morale;
  let sat = 45 + (comfort - 50) * 0.5 + (1 - price) * 30 + (crewMorale - 60) * 0.15 + techBonus(s, al.id, 'satisfaction') + (s.airports[f.from].loungeLevel > 0 && f.pax.j + f.pax.f > 0 ? 3 : 0);
  sat -= Math.max(0, arrDelay - 15) * 0.12;
  if (f.diverted) sat -= 20;
  sat = Math.max(0, Math.min(100, sat + 10));
  const w = Math.min(0.05, paxN / 20000);
  al.rolling.satisfaction = al.rolling.satisfaction * (1 - w) + sat * w;
  al.rolling.complaints += paxN * Math.max(0, (55 - sat) / 400);
  const onTime = arrDelay < 15 ? 1 : 0;
  al.rolling.onTimeRate = al.rolling.onTimeRate * 0.985 + onTime * 0.015;
  const lf = paxN / Math.max(1, ac.cabin.y + ac.cabin.j + ac.cabin.f);
  al.rolling.lf = al.rolling.lf * 0.98 + lf * 0.02;
  if (al.loyalty.enabled) al.loyalty.members += paxN * 0.04 * (sat / 70);
}

/* ------------------------------------------------------------------ contracts hooks */
function failContractFlight(s: GameState, f: Flight): void {
  const c = s.contracts.find((x) => x.id === f.contractId);
  if (!c || c.status !== 'accepted') return;
  c.status = 'failed';
  const al = s.airlines[f.airlineId];
  post(s, al, 'penalty', -c.penalty, `Contract failure penalty: ${c.title}`, c.id);
  al.reputation.reliability = Math.max(0, al.reputation.reliability - 2);
  if (al.isPlayer) addNews(s, 'player', `Contract failed: ${c.title}`, `The charter flight was cancelled. Penalty of $${Math.round(c.penalty).toLocaleString()} charged.`, 2, al.id);
}
function progressCargoContracts(s: GameState, al: Airline, f: Flight): void {
  for (const c of s.contracts) {
    if (c.kind !== 'cargo' || c.status !== 'accepted' || c.airlineId !== al.id) continue;
    if (c.from === f.from && c.to === f.plannedTo) c.progressT += f.cargoKg / 1000 * 0.5;
  }
}

/* ------------------------------------------------------------------ main update */
export function updateFlights(s: GameState): void {
  const now = s.time;
  for (const f of Object.values(s.flights)) {
    if (!s.flights[f.id]) continue;
    switch (f.status) {
      case 'scheduled':
        if (now >= f.estDep - 45 * MIN) prepare(s, f);
        break;
      case 'boarding': case 'delayed': case 'ready':
        if (now >= f.estDep) depart(s, f);
        else if (now >= f.estDep - 40 * MIN) f.status = now >= f.estDep - 8 * MIN ? 'ready' : (f.delayMin >= 15 && now < f.estDep - 40 * MIN ? 'delayed' : 'boarding');
        break;
      default:
        if (f.actDep) {
          if (now >= f.estArr) complete(s, f);
          else updatePhase(f, now);
        }
    }
  }
}

/** Fraction 0..1 of flight progress (for map rendering) and current position. */
export function flightProgress(f: Flight, now: number): number {
  if (!f.takeoff || now <= f.takeoff) return 0;
  if (now >= f.landing) return 1;
  return (now - f.takeoff) / (f.landing - f.takeoff);
}
