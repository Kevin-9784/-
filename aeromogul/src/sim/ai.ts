/**
 * AI competitor airlines. They use exactly the same systems as the player: real aircraft (leased/bought),
 * routes subject to traffic rights and performance limits, auto-scheduled rotations, pricing, staff,
 * maintenance and finances. Decisions are made weekly based on route results and cash.
 */
import { AIRCRAFT_TYPES } from '../data/aircraft';
import { AI_AIRLINE_TEMPLATES, type AiAirlineTemplate, type AiPersonality } from '../data/names';
import type { Aircraft, Airline, GameState } from './types';
import { allAirports, ap, category, airportDist, derived } from './world';
import { chance, pick, rand, randInt, weightedPick } from './rng';
import { DAY } from './time';
import { acType, legFeasibility } from './perf';
import { closeRoute, createRoute, evaluateRoute, findRoute, maxRoundTripsPerDay, routeStats, type RouteEvaluation } from './routes';
import { autoSchedule, applySchedule, scheduleHasErrors, validateSchedule } from './schedule';
import { canLease, disposeAircraft, leaseAircraft, makeAircraft, newPrice, removeAircraft } from './market';
import { checkRights } from './regulation';
import { addNews } from './news';
import { fmtM, post, totalDebt } from './finance';
import { createAirline } from './newGame';
import { hire, pilotPool, updateCoverage } from './crew';

const FLEET_PREFS: Record<AiPersonality, string[]> = {
  lowcost: ['A20N', 'B38M', 'A21N'],
  national: ['A20N', 'A21N', 'B38M', 'B789', 'A359', 'A339', 'B77W'],
  premium: ['A21N', 'BCS3', 'A359', 'B789', 'A35K', 'B78X'],
  regional: ['AT76', 'E175', 'E295', 'DH8D', 'BCS1'],
  aggressive: ['A21N', 'B38M', 'B789', 'A359', 'B77W', 'A339'],
  conservative: ['A20N', 'B738', 'A333', 'B789'],
  cargo: ['B77F', 'B76F', 'B38F', 'A332F'],
  leisure: ['A21N', 'B38M', 'A339', 'B789'],
};
const SIZE: Record<AiPersonality, [number, number]> = {
  lowcost: [14, 22], national: [16, 26], premium: [10, 16], regional: [8, 12], aggressive: [14, 22], conservative: [10, 16], cargo: [5, 8], leisure: [8, 12],
};

export function pickAiTemplates(s: GameState, count: number, playerHub: string): AiAirlineTemplate[] {
  const pool = AI_AIRLINE_TEMPLATES.filter((t) => t.hub !== playerHub);
  const chosen: AiAirlineTemplate[] = [];
  // ensure regional competition near the player first
  const P = ap(playerHub);
  const near = [...pool].sort((a, b) => airportDist(a.hub, playerHub) - airportDist(b.hub, playerHub));
  if (near[0]) chosen.push(near[0]);
  if (near[1] && count > 3 && airportDist(near[1].hub, playerHub) < 3000) chosen.push(near[1]);
  void P;
  while (chosen.length < count && chosen.length < pool.length) {
    const c = pick(s, pool);
    if (!chosen.includes(c)) chosen.push(c);
  }
  return chosen.slice(0, count);
}

function preferredTypes(s: GameState, al: Airline): string[] {
  const p = al.personality ?? 'national';
  let list = FLEET_PREFS[p].filter((id) => AIRCRAFT_TYPES[id] && !canLease(s, AIRCRAFT_TYPES[id], al));
  if (al.homeCountry === 'CN' && p !== 'cargo') list = [...list, 'C919'].filter((id) => !canLease(s, AIRCRAFT_TYPES[id], al));
  return list.length ? list : ['A20N'];
}

/** Find the best new route for an aircraft from one of the airline's hubs. */
export function planRouteFor(s: GameState, al: Airline, ac: Aircraft, sample = 28): RouteEvaluation | null {
  const t = acType(ac);
  const base = ac.location && al.hubs.includes(ac.location) ? ac.location : al.hubs[0];
  const B = ap(base);
  const served = new Set(Object.values(s.routes).filter((r) => r.airlineId === al.id).map((r) => (r.a === base ? r.b : r.b === base ? r.a : '')));
  const failed = new Set(al.aiState?.failedRoutes ?? []);
  const isCargo = t.category === 'freighter';
  const cands = allAirports().filter((a) => {
    if (a.id === base || served.has(a.id) || failed.has(`${base}-${a.id}`)) return false;
    const d = airportDist(base, a.id);
    if (d > t.rangeKm * 0.95 || d < 200) return false;
    if (isCargo && a.cargoKt < 100) return false;
    if (category(a) < (t.category === 'turboprop' ? 2 : 3)) return false;
    return true;
  });
  const picks: typeof cands = [];
  for (let i = 0; i < sample && cands.length; i++) {
    const c = weightedPick(s, cands, (a) => (isCargo ? a.cargoKt : a.paxM) * (t.rangeKm > 9000 && airportDist(base, a.id) < 2500 ? 0.2 : 1));
    if (c && !picks.includes(c)) picks.push(c);
  }
  let best: RouteEvaluation | null = null; let bestScore = -Infinity;
  for (const a of picks) {
    const rights = checkRights(s, al, base, a.id);
    if (rights.status === 'prohibited' || rights.status === 'denied' || rights.status === 'pending') continue;
    const max = Math.max(1, Math.min(3, maxRoundTripsPerDay(s, t, al.id, base, a.id)));
    for (let f = 1; f <= max; f++) {
      const e = evaluateRoute(s, al.id, base, a.id, t.id, f, ac.cabin);
      if (!e.feasible) break;
      if (e.aircraftNeeded > 1) break;
      const score = e.profitWeek;
      if (score > bestScore) { bestScore = score; best = e; }
    }
  }
  if (best && best.profitWeek < -20000 * (al.personality === 'aggressive' ? 2 : 1)) return null;
  return best;
}

export function assignAircraftToRoute(s: GameState, al: Airline, ac: Aircraft, e: RouteEvaluation): boolean {
  const rights = checkRights(s, al, e.from, e.to);
  if (rights.status === 'needs_permit') {
    // AI airlines apply and (with the same probability) receive permits; simplified to an immediate decision.
    if (!chance(s, rights.approvalChance ?? 0.5)) { al.aiState?.failedRoutes.push(`${e.from}-${e.to}`); return false; }
    post(s, al, 'permits', -(rights.permitCost ?? 0), `Traffic rights ${e.from}-${e.to}`);
    if (rights.permitKey) al.trafficRights[rights.permitKey] = { status: 'granted', until: 0, cost: rights.permitCost ?? 0 };
  }
  const r = createRoute(s, al, e.from, e.to, acType(ac).category === 'freighter' ? 'cargo' : 'pax');
  if (typeof r === 'string') return false;
  if (al.personality === 'lowcost') { r.pricingMode = 'auto'; }
  else if (al.personality === 'aggressive' || al.personality === 'national') r.pricingMode = chance(s, 0.5) ? 'competitor' : 'auto';
  else r.pricingMode = 'auto';
  const legs = autoSchedule(s, ac, r, { roundTripsPerDay: e.roundTripsPerDay, firstDepLocalMin: randInt(s, 6, 9) * 60 + randInt(s, 0, 11) * 5, days: [true, true, true, true, true, true, true], mode: e.blockMin * 2 > 20 * 60 ? 'max' : 'daily', base: e.from });
  if (!legs.length) { closeRoute(s, r.id); return false; }
  const issues = validateSchedule(s, ac, legs);
  if (scheduleHasErrors(issues)) {
    // fall back to fewer flights
    const legs2 = autoSchedule(s, ac, r, { roundTripsPerDay: 1, firstDepLocalMin: 8 * 60, days: [true, true, true, true, true, true, true], mode: e.blockMin * 2 > 20 * 60 ? 'max' : 'daily', base: e.from });
    if (!legs2.length || scheduleHasErrors(validateSchedule(s, ac, legs2))) { closeRoute(s, r.id); al.aiState?.failedRoutes.push(`${e.from}-${e.to}`); return false; }
    applySchedule(s, ac, legs2);
  } else applySchedule(s, ac, legs);
  return true;
}

/** Create an AI airline with an initial fleet and network (used at game start and for new entrants). */
export function spawnAiAirline(s: GameState, tpl: AiAirlineTemplate, startup = false): Airline {
  const al = createAirline(s, {
    name: tpl.name, iata: tpl.iata, icao: tpl.icao, homeCountry: tpl.country, hub: tpl.hub, colors: { primary: tpl.primary, secondary: tpl.secondary, accent: tpl.secondary },
    slogan: tpl.slogan, isPlayer: false, cash: 0, personality: tpl.personality,
  });
  const [lo, hi] = SIZE[tpl.personality];
  const mult = s.settings.aiDifficulty;
  const n = startup ? randInt(s, 3, 5) : Math.round(randInt(s, lo, hi) * (0.7 + 0.3 * mult));
  const types = preferredTypes(s, al);
  al.cash = (startup ? 40e6 : 80e6 + n * 6e6) * mult;
  al.aiState = { lastReview: s.time, targetFleet: Math.round(n * 1.4), mood: 0.5 + rand(s) * 0.5, failedRoutes: [] };
  for (let i = 0; i < n; i++) {
    // long-haul personalities get a mix
    const typeId = weightedPick(s, types, (id) => (AIRCRAFT_TYPES[id].category === 'widebody' || AIRCRAFT_TYPES[id].category === 'jumbo' ? 0.6 : 1.4))!;
    const t = AIRCRAFT_TYPES[typeId];
    const ageY = t.status === 'discontinued' ? randInt(s, 6, 16) : randInt(s, 0, Math.min(10, Math.max(0, new Date(s.time).getUTCFullYear() - t.entryYear)));
    const owned = chance(s, 0.45);
    const ac = makeAircraft(s, al, t, { builtAt: s.time - ageY * 365.25 * DAY, location: tpl.hub, ownership: owned ? 'owned' : 'leased', price: newPrice(s, t) * Math.exp(-0.065 * ageY) });
    if (!owned) ac.lease = { monthly: t.leaseK * 1000 * (1 - Math.min(0.6, ageY * 0.04)), startAt: s.time, endAt: s.time + randInt(s, 24, 120) * 30 * DAY, minCondition: 55, deposit: 0 };
    staggerChecks(s, ac);
    const e = planRouteFor(s, al, ac, 22);
    if (e) assignAircraftToRoute(s, al, ac, e);
  }
  initialStaff(s, al);
  return al;
}
function staggerChecks(s: GameState, ac: Aircraft): void {
  ac.hoursSinceA = rand(s) * 500; ac.hoursSinceB = rand(s) * 2800;
  ac.lastC = s.time - rand(s) * 650 * DAY; ac.lastD = s.time - rand(s) * 2000 * DAY;
}
export function initialStaff(s: GameState, al: Airline): void {
  const req = updateCoverage(s, al);
  for (const [fam, need] of Object.entries(req.pilots)) pilotPool(al, fam).count = Math.ceil(need * 1.08);
  al.staff.cabin.count = Math.ceil(req.cabin * 1.08); al.staff.mechanics.count = Math.ceil(req.mechanics * 1.05);
  al.staff.ground.count = Math.ceil(req.ground * 1.05); al.staff.admin.count = Math.ceil(req.admin);
  updateCoverage(s, al);
  void hire;
}

/** Weekly strategic review for one AI airline. */
export function aiWeekly(s: GameState, al: Airline): void {
  if (al.bankrupt || !al.aiState) return;
  const st = al.aiState;
  st.lastReview = s.time;
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === al.id);
  // 1. close persistently unprofitable routes
  for (const r of Object.values(s.routes)) {
    if (r.airlineId !== al.id || s.time - r.openedAt < 42 * DAY) continue;
    const rs = routeStats(r, 28);
    if (rs.flights >= 8 && rs.profit < -15000 * (al.personality === 'aggressive' ? 3 : 1) && rs.lf < 0.6) {
      st.failedRoutes.push(`${r.a}-${r.b}`, `${r.b}-${r.a}`);
      if (st.failedRoutes.length > 80) st.failedRoutes.splice(0, 20);
      closeRoute(s, r.id);
      addNews(s, 'competitors', `${al.name} drops ${r.a}-${r.b}`, `The route failed to reach profitability (load factor ${Math.round(rs.lf * 100)}%).`, 0, al.id);
    }
  }
  // 2. idle aircraft get new routes
  for (const ac of fleet) {
    if (ac.schedule.length || ac.status === 'delivery' || ac.currentFlightId) continue;
    if (!ac.location || !al.hubs.includes(ac.location)) {
      if (ac.location && al.hubs[0]) {
        const r0 = ac.location;
        const e = planRouteFor(s, al, { ...ac, location: al.hubs[0] } as Aircraft, 16);
        if (e && legFeasibility(s, acType(ac), r0, al.hubs[0], ac.cabin, al).ok) { assignAircraftToRoute(s, al, ac, e); }
      }
      continue;
    }
    const e = planRouteFor(s, al, ac, 20);
    if (e && assignAircraftToRoute(s, al, ac, e)) continue;
    // no viable market for this aircraft: dispose of it rather than paying for an idle airframe
    if (fleet.length > 3 && s.time - ac.acquiredAt > 21 * DAY) disposeAircraft(s, ac.id, ac.ownership === 'leased' ? 'return' : 'sell');
  }
  // 3. financial health
  const recent = al.finance.daily.slice(-28);
  const profit28 = recent.reduce((a, d) => a + d.profit, 0);
  const monthlyCost = recent.reduce((a, d) => a + d.expenses, 0);
  if (al.cash < 0 || (profit28 < 0 && al.cash < monthlyCost * 0.5)) {
    // shrink: return the least productive leased aircraft or sell the oldest owned one
    const victim = fleet.filter((a) => !a.currentFlightId).sort((a, b) => (a.stats30.revenue - a.stats30.cost) - (b.stats30.revenue - b.stats30.cost))[0];
    if (victim) {
      for (const l of victim.schedule) if (l.routeId && s.routes[l.routeId] && !fleet.some((x) => x !== victim && x.schedule.some((y) => y.routeId === l.routeId))) closeRoute(s, l.routeId);
      disposeAircraft(s, victim.id, victim.ownership === 'leased' ? 'return' : 'sell');
    }
  }
  if (al.finance.negativeDays > 75 || (al.cash < -50e6 && totalDebt(al) > 3 * (monthlyCost + 1))) { bankruptAirline(s, al); return; }
  // 4. growth
  const avgLf = (() => { let p = 0, c = 0; for (const r of Object.values(s.routes)) if (r.airlineId === al.id) { const x = routeStats(r, 14); p += x.pax; c += x.cap; } return c ? p / c : 0; })();
  const growthAppetite = (al.personality === 'aggressive' ? 1.6 : al.personality === 'conservative' ? 0.6 : 1) * s.settings.aiDifficulty * st.mood;
  const idleCount = Object.values(s.aircraft).filter((a) => a.ownerId === al.id && !a.schedule.length).length;
  if (idleCount === 0 && fleet.length < st.targetFleet * (1 + growthAppetite * 0.2) && al.cash > 25e6 && profit28 > -2e6 && (avgLf > 0.68 || fleet.length < 4) && chance(s, 0.45 * growthAppetite)) {
    const types = preferredTypes(s, al);
    const typeId = pick(s, types);
    const ac = leaseAircraft(s, al, typeId, randInt(s, 48, 120), al.hubs[0], undefined, false);
    if (typeof ac !== 'string') {
      // airlines recruit crew before the aircraft arrives
      ac.deliveryAt = Math.max(ac.deliveryAt ?? s.time, s.time + 25 * DAY);
      if (ac.lease) { ac.lease.startAt = ac.deliveryAt; }
      const e = planRouteFor(s, al, ac, 24);
      if (e && assignAircraftToRoute(s, al, ac, e)) addNews(s, 'competitors', `${al.name} launches ${e.from}-${e.to}`, `New ${AIRCRAFT_TYPES[typeId].model} service, ${e.roundTripsPerDay}x daily.`, 0, al.id);
      else { removeAircraft(s, ac.id); post(s, al, 'deposit', ac.lease?.deposit ?? 0, 'Lease order cancelled before delivery (deposit refunded)'); }
      updateCoverage(s, al);
    }
    if (profit28 > 3e6) st.targetFleet += 1;
  }
  // 5. retire very old aircraft
  for (const ac of fleet) {
    const age = (s.time - ac.builtAt) / (365.25 * DAY);
    if (age > 27 && !ac.currentFlightId && chance(s, 0.3)) {
      const routes = ac.schedule.map((l) => l.routeId).filter(Boolean) as string[];
      const replacement = leaseAircraft(s, al, preferredTypes(s, al)[0], 96, ac.location ?? al.hubs[0], undefined, true);
      if (typeof replacement !== 'string' && ac.location === replacement.location) {
        replacement.schedule = ac.schedule.map((l) => ({ ...l }));
        applySchedule(s, replacement, replacement.schedule);
      } else for (const r of routes) if (s.routes[r]) closeRoute(s, r);
      disposeAircraft(s, ac.id, ac.ownership === 'leased' ? 'return' : 'sell');
      break;
    }
  }
  // 6. hubs: open a second hub when large
  if (fleet.length > 30 && al.hubs.length < 2 && chance(s, 0.05)) {
    const domestic = allAirports().filter((a) => a.country === al.homeCountry && category(a) >= 5 && !al.hubs.includes(a.id));
    if (domestic.length) { al.hubs.push(pick(s, domestic).id); }
  }
  // 7. reacting to player: price war on contested home-hub routes
  if (al.personality === 'aggressive' || al.personality === 'lowcost' || al.personality === 'national') {
    for (const r of Object.values(s.routes)) {
      if (r.airlineId !== s.playerId) continue;
      if (!al.hubs.includes(r.a) && !al.hubs.includes(r.b)) continue;
      const mine = findRoute(s, al.id, r.a, r.b);
      if (mine && mine.pricingMode !== 'competitor' && chance(s, 0.25)) {
        mine.pricingMode = 'competitor';
        addNews(s, 'competitors', `${al.name} responds on ${r.a}-${r.b}`, `${al.name} is matching fares on its hub route where you compete.`, 1, al.id);
      }
    }
  }
}

export function bankruptAirline(s: GameState, al: Airline): void {
  if (al.bankrupt) return;
  al.bankrupt = true;
  for (const r of Object.values(s.routes)) if (r.airlineId === al.id) closeRoute(s, r.id);
  for (const ac of Object.values(s.aircraft)) if (ac.ownerId === al.id) {
    if (ac.ownership !== 'leased' && rand(s) < 0.6) {
      s.market.used.push({
        id: `us_${ac.id}`, typeId: ac.typeId, builtAt: ac.builtAt, flightHours: ac.flightHours, cycles: ac.cycles, condition: Math.round(ac.condition),
        price: Math.round(newPrice(s, acType(ac)) * Math.exp(-0.065 * ((s.time - ac.builtAt) / (365.25 * DAY))) * 0.8 / 1000) * 1000,
        seller: `${al.name} liquidation`, location: ac.location ?? al.hubs[0], listedAt: s.time, expiresAt: s.time + 45 * DAY, inspected: false, hiddenIssues: rand(s) * 0.5, leaseAvailable: false,
      });
    }
    delete s.aircraft[ac.id];
  }
  for (const f of Object.values(s.flights)) if (f.airlineId === al.id) delete s.flights[f.id];
  if (al.allianceId) { const a = s.alliances.find((x) => x.id === al.allianceId); if (a) a.members = a.members.filter((m) => m !== al.id); }
  addNews(s, 'competitors', `${al.name} files for bankruptcy`, `${al.name} has ceased operations. Its aircraft are being sold and its passengers are looking for new airlines.`, 3, al.id);
}

/** Occasionally a new airline enters the market. */
export function maybeNewEntrant(s: GameState): void {
  const active = Object.values(s.airlines).filter((a) => !a.isPlayer && !a.bankrupt);
  if (active.length >= s.settings.aiCount || !chance(s, 0.015)) return;
  const used = new Set(Object.values(s.airlines).map((a) => a.name));
  const tpl = AI_AIRLINE_TEMPLATES.filter((t) => !used.has(t.name));
  if (!tpl.length) return;
  const t = pick(s, tpl);
  const al = spawnAiAirline(s, t, true);
  addNews(s, 'competitors', `New airline: ${al.name}`, `${al.name} launches operations from ${t.hub} with ${Object.values(s.aircraft).filter((a) => a.ownerId === al.id).length} aircraft.`, 1, al.id);
}
export { derived, fmtM };
