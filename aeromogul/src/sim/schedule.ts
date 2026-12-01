/** Timetables: aircraft weekly rotations, validation (continuity, turnaround, curfews, slots, crew) and auto-scheduling. */
import type { Aircraft, GameState, Route, ScheduleLeg } from './types';
import { WEEK_MIN, DAY_NAMES, fmtHM, MIN } from './time';
import { acType, legFeasibility, legPerformance, minTurnaround } from './perf';
import { ap, derived } from './world';
import { checkRights } from './regulation';
import { newId } from './rng';
import { bumpNetwork } from './demand';
import { clearFutureFlights } from './flights';
import { invalidateSlotCache, slotHeadroom } from './routes';
import { checkDurationH } from './maintenance';

export interface ScheduleIssue { severity: 'error' | 'warning' | 'info'; legId?: string; message: string }

export function legArrMin(s: GameState, ac: Aircraft, leg: ScheduleLeg): number {
  return leg.depWeekMin + legPerformance(s, ac, leg.from, leg.to, 0.8, ac.ownerId).blockMin;
}
function localWeekMin(airport: string, utcWeekMin: number): number {
  return (((utcWeekMin + Math.round(ap(airport).utc * 60)) % WEEK_MIN) + WEEK_MIN) % WEEK_MIN;
}
export function utcFromLocal(airport: string, localWeekMin: number): number {
  return (((localWeekMin - Math.round(ap(airport).utc * 60)) % WEEK_MIN) + WEEK_MIN) % WEEK_MIN;
}
function curfewAt(s: GameState, airport: string, utcWeekMin: number): boolean {
  const c = derived(s, airport).curfew;
  if (!c) return false;
  const m = localWeekMin(airport, utcWeekMin) % 1440;
  return c[0] > c[1] ? m >= c[0] || m < c[1] : m >= c[0] && m < c[1];
}
export function describeLeg(s: GameState, leg: ScheduleLeg): string {
  const lm = localWeekMin(leg.from, leg.depWeekMin);
  return `${leg.flightNo} ${leg.from}-${leg.to} ${DAY_NAMES[Math.floor(lm / 1440)]} ${fmtHM(lm % 1440)} local`;
}

export function sortLegs(legs: ScheduleLeg[]): ScheduleLeg[] { return [...legs].sort((a, b) => a.depWeekMin - b.depWeekMin); }

export function validateSchedule(s: GameState, ac: Aircraft, legsIn: ScheduleLeg[]): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  const legs = sortLegs(legsIn);
  if (!legs.length) return issues;
  const t = acType(ac);
  const al = s.airlines[ac.ownerId];
  const turn = minTurnaround(s, t, al.id);
  let longestGround = 0;
  let blockWeek = 0;
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const next = legs[(i + 1) % legs.length];
    const perf = legPerformance(s, ac, leg.from, leg.to, 0.8, al.id);
    blockWeek += perf.blockMin;
    const arr = leg.depWeekMin + perf.blockMin;
    const nextDep = i + 1 < legs.length ? next.depWeekMin : next.depWeekMin + WEEK_MIN;
    if (next.from !== leg.to) issues.push({ severity: 'error', legId: next.id, message: `Continuity: ${describeLeg(s, next)} departs ${next.from}, but the aircraft will be at ${leg.to}.` });
    const ground = nextDep - arr;
    if (legs.length === 1) {
      if (leg.from !== leg.to) issues.push({ severity: 'error', legId: leg.id, message: 'A one-leg weekly rotation never returns to its origin. Add a return leg.' });
    } else if (ground < turn) issues.push({ severity: 'error', legId: next.id, message: `Turnaround at ${leg.to} is ${Math.round(ground)} min; ${t.model} needs at least ${turn} min.` });
    longestGround = Math.max(longestGround, ground);
    const fz = legFeasibility(s, t, leg.from, leg.to, ac.cabin, al);
    for (const m of fz.issues) issues.push({ severity: 'error', legId: leg.id, message: `${leg.from}-${leg.to}: ${m}` });
    const rights = checkRights(s, al, leg.from, leg.to);
    if (rights.status !== 'ok') issues.push({ severity: 'error', legId: leg.id, message: `${leg.from}-${leg.to}: ${rights.reason}` });
    if (curfewAt(s, leg.from, leg.depWeekMin)) issues.push({ severity: 'error', legId: leg.id, message: `${describeLeg(s, leg)} departs during the ${leg.from} night curfew.` });
    if (curfewAt(s, leg.to, arr % WEEK_MIN)) issues.push({ severity: 'error', legId: leg.id, message: `${leg.flightNo} arrives at ${leg.to} during its night curfew.` });
    if (perf.blockMin > 18 * 60) issues.push({ severity: 'error', legId: leg.id, message: `${leg.flightNo} block time exceeds maximum flight duty even with augmented crew.` });
    else if (perf.blockMin > 12 * 60) issues.push({ severity: 'info', legId: leg.id, message: `${leg.flightNo} requires an augmented crew of 4 pilots.` });
    else if (perf.blockMin > 8 * 60) issues.push({ severity: 'info', legId: leg.id, message: `${leg.flightNo} requires a 3-pilot crew.` });
    for (const apt of [leg.from, leg.to]) {
      if (derived(s, apt).slotCoordinated && slotHeadroom(s, apt) <= 0) issues.push({ severity: 'warning', legId: leg.id, message: `${apt} is slot-constrained at peak hours; expect congestion delays.` });
    }
  }
  if (legs.length > 1 && longestGround < checkDurationH(ac, 'A') * 60) issues.push({ severity: 'warning', message: `No ground window of ${checkDurationH(ac, 'A')} h for A-checks. The aircraft will miss flights when checks fall due.` });
  if (ac.location && legs[0] && !ac.currentFlightId) {
    // which leg departs next from now?
    const first = legs[0];
    if (!legs.some((l) => l.from === ac.location)) issues.push({ severity: 'warning', message: `Aircraft is at ${ac.location}, which is not in this rotation. A positioning (ferry) flight will be needed${s.settings.autoFerry ? ' and will be operated automatically' : ''}.` });
    void first;
  }
  const util = blockWeek / 60 / 7;
  issues.push({ severity: 'info', message: `Utilisation: ${util.toFixed(1)} block hours per day (${legs.length} flights/week).` });
  return issues;
}
export function scheduleHasErrors(issues: ScheduleIssue[]): boolean { return issues.some((i) => i.severity === 'error'); }

export function applySchedule(s: GameState, ac: Aircraft, legs: ScheduleLeg[]): void {
  ac.schedule = sortLegs(legs);
  clearFutureFlights(s, ac.id);
  bumpNetwork(s);
  invalidateSlotCache();
}

export function makeLeg(s: GameState, route: Route | null, from: string, to: string, depWeekMin: number, flightNo: string, kind: 'pax' | 'cargo' = 'pax'): ScheduleLeg {
  return { id: newId(s, 'lg'), routeId: route?.id ?? null, from, to, depWeekMin: ((Math.round(depWeekMin) % WEEK_MIN) + WEEK_MIN) % WEEK_MIN, flightNo, kind };
}
export function flightNumber(s: GameState, route: Route, outbound: boolean): string {
  const al = s.airlines[route.airlineId];
  return `${al.iata}${route.flightBase + (outbound ? 0 : 1)}`;
}

export interface AutoOptions { roundTripsPerDay: number; firstDepLocalMin: number; days: boolean[]; mode: 'daily' | 'max'; base?: string; extraTurnMin?: number }
/** Build a shuttle rotation on a route for an aircraft (keeps any legs on other routes if requested by caller). */
export function autoSchedule(s: GameState, ac: Aircraft, route: Route, o: AutoOptions): ScheduleLeg[] {
  const t = acType(ac);
  const al = s.airlines[ac.ownerId];
  const base = o.base ?? (ac.location === route.b ? route.b : route.a);
  const other = base === route.a ? route.b : route.a;
  const turn = minTurnaround(s, t, al.id) + (o.extraTurnMin ?? 5);
  const out = legPerformance(s, ac, base, other, 0.8, al.id).blockMin;
  const back = legPerformance(s, ac, other, base, 0.8, al.id).blockMin;
  const kind: 'pax' | 'cargo' = t.category === 'freighter' || route.kind === 'cargo' ? 'cargo' : 'pax';
  const fnOut = flightNumber(s, route, base === route.a), fnBack = flightNumber(s, route, base !== route.a);
  const legs: ScheduleLeg[] = [];
  const round5 = (m: number) => Math.ceil(m / 5) * 5;
  const pushAfterCurfew = (airport: string, utc: number) => {
    let m = utc; let guard = 0;
    while (curfewAt(s, airport, ((m % WEEK_MIN) + WEEK_MIN) % WEEK_MIN) && guard++ < 200) m += 15;
    return m;
  };
  if (o.mode === 'daily') {
    const startDay = o.days.findIndex((d) => d);
    if (startDay < 0) return legs;
    for (let d = 0; d < 7; d++) {
      if (!o.days[d]) continue;
      // latest time the aircraft must be back at base: next enabled day's first departure
      let nd = (d + 1) % 7; let gap = 1;
      while (!o.days[nd] && gap < 7) { nd = (nd + 1) % 7; gap++; }
      let t0 = utcFromLocal(base, d * 1440 + o.firstDepLocalMin);
      const dayStartUtc = t0;
      const limit = dayStartUtc + gap * 1440 - turn;
      for (let i = 0; i < o.roundTripsPerDay; i++) {
        t0 = round5(pushAfterCurfew(base, t0));
        const arrOut = t0 + out;
        let depBack = round5(pushAfterCurfew(other, arrOut + turn));
        const arrBack = depBack + back;
        if (curfewAt(s, other, ((arrOut % WEEK_MIN) + WEEK_MIN) % WEEK_MIN)) break;
        if (curfewAt(s, base, ((arrBack % WEEK_MIN) + WEEK_MIN) % WEEK_MIN)) break;
        if (arrBack > limit) break;
        legs.push(makeLeg(s, route, base, other, t0, fnOut, kind));
        legs.push(makeLeg(s, route, other, base, depBack, fnBack, kind));
        t0 = arrBack + turn;
        void depBack;
      }
    }
  } else {
    const start = utcFromLocal(base, o.firstDepLocalMin);
    let t0 = start;
    const end = start + WEEK_MIN;
    let guard = 0;
    while (guard++ < 200) {
      t0 = round5(pushAfterCurfew(base, t0));
      const arrOut = t0 + out;
      const depBack = round5(pushAfterCurfew(other, arrOut + turn));
      const arrBack = depBack + back;
      if (arrBack + turn > end) break;
      if (curfewAt(s, other, ((arrOut % WEEK_MIN) + WEEK_MIN) % WEEK_MIN) || curfewAt(s, base, ((arrBack % WEEK_MIN) + WEEK_MIN) % WEEK_MIN)) { t0 += 60; continue; }
      legs.push(makeLeg(s, route, base, other, t0, fnOut, kind));
      legs.push(makeLeg(s, route, other, base, depBack, fnBack, kind));
      if (legs.length / 2 >= o.roundTripsPerDay * 7) break;
      t0 = arrBack + turn;
    }
  }
  return sortLegs(legs);
}

/** Weekly utilisation in block hours. */
export function weeklyBlockHours(s: GameState, ac: Aircraft): number {
  return ac.schedule.reduce((a, l) => a + legPerformance(s, ac, l.from, l.to, 0.8, ac.ownerId).blockMin, 0) / 60;
}
export { MIN };
