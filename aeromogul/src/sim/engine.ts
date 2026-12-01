/**
 * Simulation engine: advances time in fixed 5-minute steps. Flights are processed every step; hourly,
 * daily, weekly and monthly systems run on boundaries. The engine is deterministic given the seed.
 */
import type { GameState } from './types';
import { DAY, HOUR, MIN } from './time';
import { updateFlights, generateFlights, takeDayCounters, resetDayCounters } from './flights';
import { maintenanceHourly, maintenanceDaily } from './maintenance';
import { updateWeather } from './weather';
import { economyDaily } from './economy';
import { eventsDaily, decisionsDaily, laborDecision } from './events';
import { processPermits } from './regulation';
import { processDeliveries, refreshUsedMarket, marketMonthly } from './market';
import { crewDaily, crewMonthly, laborCheck } from './crew';
import { reputationDaily } from './reputation';
import { pricingDaily } from './pricing';
import { contractsDaily, generateContracts } from './contracts';
import { allianceDaily, allianceMonthly } from './alliances';
import { airportMonthly, constructionDaily, infraDailyCosts } from './infrastructure';
import { researchDaily } from './researchActions';
import { progressionDaily, offerChallenges, crisisMission } from './progression';
import { runAdvisor, advisorFollowUps } from './advisor';
import { aiWeekly, maybeNewEntrant, bankruptAirline } from './ai';
import { computeMarkets } from './demand';
import { dailyClose, monthClose, post, hullValueForInsurance, computeCreditRating } from './finance';
import { ensureRegistry } from './world';
import { addNews } from './news';
import { acType } from './perf';

export const STEP_MIN = 5;
const marketsVer = new WeakMap<GameState, { ver: number; hour: number }>();

export function advance(s: GameState, minutes: number): void {
  ensureRegistry(s);
  let remaining = Math.max(0, minutes);
  while (remaining > 0) {
    const step = Math.min(STEP_MIN, remaining);
    remaining -= step;
    s.time += step * MIN;
    tick(s);
  }
}

function tick(s: GameState): void {
  const day = Math.floor(s.time / DAY);
  const hour = Math.floor(s.time / HOUR);
  if (day !== s.counters.lastDay) {
    daily(s, day);
  }
  const ver = (s as unknown as { _netVer?: number })._netVer ?? 0;
  const mv = marketsVer.get(s);
  if (!mv || ver !== mv.ver) {
    computeMarkets(s); marketsVer.set(s, { ver, hour });
    generateFlights(s);
  }
  updateFlights(s);
  if (hour !== s.counters.lastHour) {
    s.counters.lastHour = hour;
    maintenanceHourly(s);
    generateFlights(s);
    if (hour % 3 === 0) updateWeather(s);
  }
}

function daily(s: GameState, day: number): void {
  s.counters.lastDay = day;
  const date = new Date(s.time);
  const newMonth = date.getUTCMonth() !== s.counters.lastMonth;
  const week = Math.floor(day / 7);
  // close yesterday's books
  for (const al of Object.values(s.airlines)) {
    if (al.bankrupt && !al.isPlayer) continue;
    fixedDailyCosts(s, al);
    const entries = takeDayCounters(al.id);
    let pax = 0, seats = 0, flights = 0, cancelled = 0, delayed = 0, cargo = 0;
    for (const e of entries) {
      if (e.status === 'cancelled') { cancelled++; continue; }
      flights++; pax += e.pax; seats += e.seats; cargo += e.cargoKg / 1000;
      if (e.delayMin >= 15) delayed++;
    }
    const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === al.id && a.status !== 'delivery').length;
    const routes = Object.values(s.routes).filter((r) => r.airlineId === al.id).length;
    dailyClose(s, al, { pax, seats, flights, cancelled, delayed, cargoT: Math.round(cargo * 10) / 10, fleet, routes, fuelPrice: Math.round(s.world.fuel.price) });
  }
  resetDayCounters();
  for (const a of Object.values(s.airports)) { a.stats.movementsToday = 0; a.stats.paxToday = 0; }
  // world
  economyDaily(s);
  const eventsBefore = s.world.events.length;
  eventsDaily(s);
  if (s.world.events.length > eventsBefore) {
    const e = s.world.events[s.world.events.length - 1];
    if (['fuel_crisis', 'pandemic', 'recession'].includes(e.type)) crisisMission(s, e.title, Math.round((e.endAt - e.startAt) / DAY));
  }
  decisionsDaily(s);
  processPermits(s);
  processDeliveries(s);
  maintenanceDaily(s);
  constructionDaily(s);
  for (const al of Object.values(s.airlines)) {
    if (al.bankrupt) continue;
    crewDaily(s, al);
    reputationDaily(s, al);
    allianceDaily(s, al);
    infraDailyCosts(s, al);
  }
  pricingDaily(s);
  contractsDaily(s);
  researchDaily(s);
  // rolling 30-day aircraft stats decay
  for (const ac of Object.values(s.aircraft)) {
    const k = 29 / 30;
    ac.stats30.revenue *= k; ac.stats30.cost *= k; ac.stats30.flights *= k; ac.stats30.hours *= k; ac.stats30.delays *= k;
  }
  // AI: each airline reviews on its own weekday
  const ais = Object.values(s.airlines).filter((a) => !a.isPlayer && !a.bankrupt);
  ais.forEach((al, i) => { if ((day + i) % 7 === 0) aiWeekly(s, al); });
  // weekly
  if (week !== s.counters.lastWeek) {
    s.counters.lastWeek = week;
    refreshUsedMarket(s, 5);
    generateContracts(s, 3);
    offerChallenges(s);
    maybeNewEntrant(s);
  }
  if (newMonth) {
    s.counters.lastMonth = date.getUTCMonth();
    for (const al of Object.values(s.airlines)) {
      if (al.bankrupt) continue;
      monthClose(s, al);
      crewMonthly(s, al);
      allianceMonthly(s, al);
      const labor = laborCheck(s, al);
      if (labor) {
        if (al.isPlayer) laborDecision(s, al, labor.group, labor.raisePct);
        else {
          const g = labor.group;
          if (g === 'pilots') for (const p of Object.values(al.staff.pilots)) p.salaryMult *= 1 + labor.raisePct / 100;
          else al.staff[g].salaryMult *= 1 + labor.raisePct / 100;
        }
      }
    }
    marketMonthly(s);
    airportMonthly(s);
  }
  progressionDaily(s);
  advisorFollowUps(s);
  if (s.time - s.advisor.lastRun > 3 * DAY) runAdvisor(s, (day % 7) === 0);
  checkPlayerSolvency(s);
  computeMarkets(s);
  marketsVer.set(s, { ver: (s as unknown as { _netVer?: number })._netVer ?? 0, hour: Math.floor(s.time / HOUR) });
  generateFlights(s);
}

/** Leases, insurance, admin overhead, parking. */
function fixedDailyCosts(s: GameState, al: ReturnType<() => GameState['airlines'][string]>): void {
  let lease = 0, parking = 0;
  for (const ac of Object.values(s.aircraft)) {
    if (ac.ownerId !== al.id) continue;
    if (ac.ownership === 'leased' && ac.lease && ac.status !== 'delivery') {
      lease += ac.lease.monthly / 30.44;
      if (s.time > ac.lease.endAt && !ac.currentFlightId) {
        // lease expiry: extend automatically for 12 months at 90% of rate (player is notified)
        ac.lease.endAt = s.time + 365 * DAY; ac.lease.monthly *= 0.9;
        if (al.isPlayer) addNews(s, 'market', `Lease extended: ${ac.registration}`, 'The lease expired and was automatically extended for 12 months at a 10% lower rate. Return the aircraft from the Fleet page if no longer needed.', 1, al.id);
      }
    }
    if (ac.status !== 'delivery' && !ac.currentFlightId && !ac.schedule.length) parking += acType(ac).mtowT * 0.6;
  }
  if (lease) post(s, al, 'lease', -lease, 'Aircraft lease payments (daily accrual)');
  if (parking) post(s, al, 'parking', -parking * 24 / 10, 'Parking for idle aircraft');
  const hull = hullValueForInsurance(s, al);
  if (hull) post(s, al, 'insurance', -hull * 0.004 / 365, 'Hull & liability insurance');
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === al.id).length;
  post(s, al, 'admin', -(1500 + fleet * 350) * (al.isPlayer ? 1 : 0.8), 'Head office, IT & administration');
}

function checkPlayerSolvency(s: GameState): void {
  const al = s.airlines[s.playerId];
  if (!al || s.gameOver) return;
  if (al.cash < 0 && al.finance.negativeDays === 14) addNews(s, 'emergency', 'Financial warning: two weeks in overdraft', 'Raise cash (loans, asset sales, cost cuts) within 30 days or the airline will be declared bankrupt.', 3, al.id);
  if (al.cash < 0 && al.finance.negativeDays >= 45) {
    al.finance.creditRating = computeCreditRating(s, al);
    s.gameOver = { at: s.time, reason: `${al.name} has been insolvent for 45 days and creditors have filed for bankruptcy.` };
    s.paused = true;
    addNews(s, 'emergency', `${al.name} declared bankrupt`, s.gameOver.reason, 3, al.id);
  }
  al.finance.bankruptcyWarning = al.cash < 0 && al.finance.negativeDays >= 7;
  void bankruptAirline;
}
