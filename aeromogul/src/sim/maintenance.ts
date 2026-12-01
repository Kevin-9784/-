/** Maintenance & reliability: A/B/C/D checks, condition, failure probability, AOG repairs, auto-planning. */
import type { Aircraft, CheckType, Flight, GameState } from './types';
import { acType } from './perf';
import { DAY, HOUR, MIN } from './time';
import { derived } from './world';
import { post, fmtM } from './finance';
import { addNews } from './news';
import { techBonus } from './research';
import { clearFutureFlights } from './flights';

export const CHECK_INTERVAL = { A: 600, B: 3000 } as const;       // flight hours
export const CHECK_INTERVAL_DAYS = { C: 730, D: 2190 } as const;  // calendar days
export const CHECK_LABEL: Record<CheckType, string> = { A: 'A-check (line)', B: 'B-check', C: 'C-check (heavy)', D: 'D-check (structural overhaul)' };

export function checkDurationH(ac: Aircraft, c: CheckType, ownHangar = false): number {
  const t = acType(ac);
  const big = t.category === 'widebody' || t.category === 'jumbo' || (t.category === 'freighter' && t.mtowT > 150) ? 1.5 : t.category === 'turboprop' || t.category === 'bizjet' ? 0.7 : 1;
  const base = { A: 9, B: 30, C: 240, D: 840 }[c];
  return Math.round(base * big * (ownHangar ? 0.85 : 1));
}
export function checkCost(s: GameState, ac: Aircraft, c: CheckType, ownHangar = false): number {
  const t = acType(ac);
  const age = (s.time - ac.builtAt) / (365.25 * DAY);
  const ageF = 1 + age * 0.03;
  const base = { A: t.maintPerHour * 28, B: t.maintPerHour * 130, C: t.priceM * 1e6 * 0.009 + 150000, D: t.priceM * 1e6 * 0.035 + 600000 }[c];
  return Math.round(base * ageF * (ownHangar ? 0.8 : 1) * (1 - techBonus(s, ac.ownerId, 'maint')));
}
export function checkCapable(s: GameState, airport: string, c: CheckType, airlineId: string): { ok: boolean; own: boolean } {
  const dyn = s.airports[airport];
  const own = (dyn.bases[airlineId] ?? 0) > 0 || (dyn.ownerId === airlineId && dyn.hangarLevel > 0);
  const lvl = derived(s, airport).mroLevel + (own ? 2 : 0);
  const need = { A: 1, B: 1, C: 2, D: 3 }[c];
  return { ok: lvl >= need, own };
}

export interface CheckStatus { type: CheckType; pct: number; due: boolean; overdue: boolean; label: string }
export function checkStatus(s: GameState, ac: Aircraft): CheckStatus[] {
  const daysC = (s.time - ac.lastC) / DAY, daysD = (s.time - ac.lastD) / DAY;
  const list: CheckStatus[] = [
    { type: 'A', pct: ac.hoursSinceA / CHECK_INTERVAL.A, due: false, overdue: false, label: `${Math.round(ac.hoursSinceA)} / ${CHECK_INTERVAL.A} FH` },
    { type: 'B', pct: ac.hoursSinceB / CHECK_INTERVAL.B, due: false, overdue: false, label: `${Math.round(ac.hoursSinceB)} / ${CHECK_INTERVAL.B} FH` },
    { type: 'C', pct: daysC / CHECK_INTERVAL_DAYS.C, due: false, overdue: false, label: `${Math.round(daysC)} / ${CHECK_INTERVAL_DAYS.C} days` },
    { type: 'D', pct: daysD / CHECK_INTERVAL_DAYS.D, due: false, overdue: false, label: `${Math.round(daysD)} / ${CHECK_INTERVAL_DAYS.D} days` },
  ];
  for (const c of list) { c.due = c.pct >= 0.9; c.overdue = c.pct > 1.0; }
  return list;
}
function overduePenalty(s: GameState, ac: Aircraft): number {
  return checkStatus(s, ac).reduce((a, c) => a + Math.max(0, c.pct - 1), 0);
}

/** Probability of a technical issue at dispatch. */
export function failureProbability(s: GameState, ac: Aircraft): number {
  const t = acType(ac);
  const age = (s.time - ac.builtAt) / (365.25 * DAY);
  const al = s.airlines[ac.ownerId];
  const mech = al?.coverage.mechanics ?? 1;
  let p = (1 - t.reliability) * 0.5;
  p *= 1 + Math.max(0, age - 5) * 0.04;
  if (ac.condition < 80) p *= 1 + (80 - ac.condition) / 30;
  p *= 1 + overduePenalty(s, ac) * 4;
  p *= 1 - techBonus(s, ac.ownerId, 'reliability');
  if (mech < 1) p *= 1 + (1 - mech) * 2;
  p *= s.settings.failureRateMult;
  return Math.min(0.25, Math.max(0, p));
}

export function startRepair(s: GameState, ac: Aircraft, hours: number, airport?: string): void {
  const t = acType(ac);
  const cost = Math.round(t.maintPerHour * hours * 3 + t.priceM * 1000 * hours * 0.2);
  ac.status = 'aog';
  const until = s.time + hours * HOUR;
  ac.maintenance = { type: 'repair', until, airport: airport ?? ac.location ?? '', cost };
  ac.readyAt = until;
  const al = s.airlines[ac.ownerId];
  post(s, al, 'maintenance', -cost, `Unscheduled repair ${ac.registration} (${hours}h AOG)`, ac.id);
  ac.history.unshift({ date: s.time, type: 'repair', cost, airport: airport ?? ac.location ?? '', note: `Component failure, ${hours}h AOG` });
  if (ac.history.length > 40) ac.history.pop();
  ac.condition = Math.min(100, ac.condition + 2);
}

/** Begin a scheduled check now at the aircraft's current airport. */
export function startCheck(s: GameState, ac: Aircraft, c: CheckType, force = false): string | null {
  if (ac.currentFlightId) return 'Aircraft is flying.';
  if (!ac.location) return 'Aircraft location unknown.';
  if (ac.status === 'maintenance' || ac.status === 'aog') return 'Aircraft already in maintenance.';
  const cap = checkCapable(s, ac.location, c, ac.ownerId);
  if (!cap.ok && !force) return `${ac.location} lacks facilities for a ${c}-check. Ferry the aircraft to a larger airport or build a hangar.`;
  const al = s.airlines[ac.ownerId];
  const mech = al.coverage.mechanics ?? 1;
  const dur = checkDurationH(ac, c, cap.own) * (mech < 1 ? 1 + (1 - mech) : 1);
  const cost = checkCost(s, ac, c, cap.own);
  post(s, al, 'maintenance', -cost, `${CHECK_LABEL[c]} ${ac.registration} at ${ac.location}`, ac.id);
  ac.status = 'maintenance';
  ac.maintenance = { type: c, until: s.time + dur * HOUR, airport: ac.location, cost };
  ac.readyAt = ac.maintenance.until;
  ac.history.unshift({ date: s.time, type: c, cost, airport: ac.location, note: `${CHECK_LABEL[c]} (${Math.round(dur)} h)` });
  if (ac.history.length > 40) ac.history.pop();
  if (al.isPlayer && c !== 'A') addNews(s, 'airline', `${ac.registration} entered ${CHECK_LABEL[c]}`, `Expected back in service ${new Date(ac.maintenance.until).toISOString().slice(0, 16).replace('T', ' ')}Z. Cost ${fmtM(cost)}.`, 1, al.id, `aircraft:${ac.id}`);
  return null;
}
function finishCheck(s: GameState, ac: Aircraft): void {
  const m = ac.maintenance!;
  if (m.type === 'repair') { /* repair restores condition modestly (applied at start) */ }
  else {
    const c = m.type;
    ac.hoursSinceA = 0;
    if (c === 'A') ac.condition = Math.min(100, ac.condition + 2.5);
    if (c === 'B' || c === 'C' || c === 'D') { ac.hoursSinceB = 0; ac.condition = Math.min(100, ac.condition + 8); }
    if (c === 'C' || c === 'D') { ac.lastC = s.time; ac.condition = Math.min(100, ac.condition + 18); }
    if (c === 'D') { ac.lastD = s.time; ac.condition = Math.max(ac.condition, 94); }
  }
  ac.status = 'active'; ac.maintenance = null;
  ac.readyAt = s.time;
  const al = s.airlines[ac.ownerId];
  if (al?.isPlayer && m.type !== 'A' && m.type !== 'repair') addNews(s, 'airline', `${ac.registration} returned to service`, `${CHECK_LABEL[m.type as CheckType]} complete. Condition ${Math.round(ac.condition)}%.`, 1, al.id, `aircraft:${ac.id}`);
}

/** Condition wear after each flight + opportunistic A-checks during long ground times. */
export function onFlightCompleted(s: GameState, ac: Aircraft, f: Flight): void {
  const blockH = f.blockMin / 60;
  ac.condition = Math.max(5, ac.condition - (0.012 * blockH + 0.02) * (1 + Math.max(0, (s.time - ac.builtAt) / (365.25 * DAY) - 10) * 0.03));
  tryOpportunisticA(s, ac);
}
function nextDeparture(s: GameState, ac: Aircraft): number {
  let next = Infinity;
  for (const f of Object.values(s.flights)) if (f.aircraftId === ac.id && f.estDep < next) next = f.estDep;
  return next;
}
function tryOpportunisticA(s: GameState, ac: Aircraft): void {
  if (!ac.location || ac.status !== 'active') return;
  const sts = checkStatus(s, ac);
  const a = sts[0], b = sts[1];
  const wantB = b.pct >= 0.85;
  const want: CheckType | null = wantB ? 'B' : a.pct >= 0.8 ? 'A' : null;
  if (!want) return;
  const cap = checkCapable(s, ac.location, want, ac.ownerId);
  if (!cap.ok) return;
  const dur = checkDurationH(ac, want, cap.own) * HOUR;
  const gap = nextDeparture(s, ac) - ac.readyAt;
  if (gap >= dur + 30 * MIN || (want === 'A' && a.pct > 1.05) || (want === 'B' && b.pct > 1.05)) startCheck(s, ac, want);
}

/** Hourly maintenance processing. */
export function maintenanceHourly(s: GameState): void {
  for (const ac of Object.values(s.aircraft)) {
    if ((ac.status === 'maintenance' || ac.status === 'aog') && ac.maintenance && s.time >= ac.maintenance.until) finishCheck(s, ac);
    else if (ac.status === 'active' && !ac.currentFlightId && ac.location && (ac.hoursSinceA / CHECK_INTERVAL.A > 0.8 || ac.hoursSinceB / CHECK_INTERVAL.B > 0.85)) tryOpportunisticA(s, ac);
  }
}

/** Daily: heavy check planning (auto) and regulatory grounding of badly overdue aircraft. */
export function maintenanceDaily(s: GameState): void {
  for (const ac of Object.values(s.aircraft)) {
    if (ac.status !== 'active' || ac.currentFlightId || !ac.location) continue;
    const al = s.airlines[ac.ownerId];
    if (!al) continue;
    const sts = checkStatus(s, ac);
    const auto = !al.isPlayer || s.settings.autoMaintenance;
    for (const c of [sts[3], sts[2]]) {
      const grace = c.pct > 1.08;
      if ((auto && c.pct >= 0.97) || grace) {
        const cap = checkCapable(s, ac.location, c.type, ac.ownerId);
        if (!cap.ok) {
          if (grace && al.isPlayer) addNews(s, 'emergency', `${ac.registration} ${c.type}-check overdue`, `Regulators will ground the aircraft unless it is ferried to an airport with heavy maintenance facilities.`, 2, al.id, `aircraft:${ac.id}`);
          continue;
        }
        const err = startCheck(s, ac, c.type);
        if (!err) {
          clearFutureFlightsDuring(s, ac);
          if (grace && al.isPlayer) addNews(s, 'airline', `${ac.registration} grounded for overdue ${c.type}-check`, 'Mandatory maintenance started. Scheduled flights during the check are cancelled.', 2, al.id);
        }
        break;
      }
    }
  }
}
function clearFutureFlightsDuring(s: GameState, ac: Aircraft): void {
  // flights in the maintenance window will be cancelled at their readiness check (aircraft in maintenance),
  // with spare-aircraft substitution attempted first. Nothing else to do here; kept for clarity.
  void clearFutureFlights; void ac; void s;
}

export function maintenanceSummary(s: GameState, airlineId: string) {
  let due = 0, overdue = 0, inMx = 0, aog = 0, avgCond = 0, n = 0;
  for (const ac of Object.values(s.aircraft)) {
    if (ac.ownerId !== airlineId || ac.status === 'delivery') continue;
    n++; avgCond += ac.condition;
    const st = checkStatus(s, ac);
    if (st.some((c) => c.overdue)) overdue++; else if (st.some((c) => c.due)) due++;
    if (ac.status === 'maintenance') inMx++;
    if (ac.status === 'aog') aog++;
  }
  return { due, overdue, inMx, aog, avgCond: n ? avgCond / n : 0, n };
}
