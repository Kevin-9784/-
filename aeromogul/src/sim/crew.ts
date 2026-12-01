/**
 * Crew & employees. Staff are modelled as pools per group (pilots per type-rating family) with morale,
 * fatigue, experience and salary levels, plus individually named executives. Requirements are derived
 * from actual aircraft rotations (block hours, augmented crews on long flights, duty limits).
 */
import { FIRST_NAMES, LAST_NAMES } from '../data/names';
import { COUNTRIES } from '../data/countries';
import type { Aircraft, Airline, ExecRole, Executive, GameState, PilotPool, Staff, StaffGroup, StaffPool } from './types';
import { acType, legPerformance } from './perf';
import { DAY } from './time';
import { newId, pick, rand, randInt } from './rng';
import { post, fmtM } from './finance';
import { techBonus } from './research';
import { addNews } from './news';

export const GROUP_LABEL: Record<StaffGroup, string> = {
  pilots: 'Pilots', cabin: 'Cabin crew', mechanics: 'Mechanics', ground: 'Ground staff', admin: 'Management & admin', airport: 'Airport staff', research: 'R&D specialists',
};
const BASE_SALARY: Record<StaffGroup, number> = { pilots: 11000, cabin: 3400, mechanics: 6000, ground: 3200, admin: 5500, airport: 3400, research: 8500 };
export const RECRUIT_COST: Record<StaffGroup, number> = { pilots: 18000, cabin: 3500, mechanics: 7000, ground: 2000, admin: 4000, airport: 2000, research: 9000 };
export const RECRUIT_DAYS: Record<StaffGroup, number> = { pilots: 21, cabin: 14, mechanics: 14, ground: 7, admin: 10, airport: 7, research: 21 };
export const EXEC_ROLES: { role: ExecRole; title: string; effect: string }[] = [
  { role: 'CEO', title: 'Chief Executive Officer', effect: 'Improves morale and reputation growth' },
  { role: 'COO', title: 'Chief Operating Officer', effect: 'Reduces crew requirements and delays' },
  { role: 'CFO', title: 'Chief Financial Officer', effect: 'Lowers borrowing costs' },
  { role: 'CCO', title: 'Chief Commercial Officer', effect: 'Boosts marketing effectiveness' },
  { role: 'CPO', title: 'Chief Pilot / Safety', effect: 'Improves safety, reduces fatigue' },
  { role: 'CTO', title: 'Head of Engineering', effect: 'Reduces maintenance cost & failures' },
];

export function wageIndex(al: Airline): number { return 0.35 + 0.65 * Math.min(1.5, COUNTRIES[al.homeCountry]?.wealth ?? 1); }
export function salaryOf(al: Airline, g: StaffGroup, mult = 1): number { return BASE_SALARY[g] * wageIndex(al) * mult; }

function pool(count = 0): StaffPool { return { count, salaryMult: 1, morale: 70, fatigue: 10, experience: 50, hiring: [] }; }
export function makeStaff(s: GameState, al: Airline): Staff {
  return {
    pilots: {}, cabin: pool(), mechanics: pool(), ground: pool(), admin: pool(5), airport: pool(), research: pool(),
    execs: [], nextNegotiation: s.time + 300 * DAY, strikeUntil: 0,
  };
}
export function pilotPool(al: Airline, family: string): PilotPool {
  if (!al.staff.pilots[family]) al.staff.pilots[family] = { ...pool(), family, training: [] };
  return al.staff.pilots[family];
}
export function makeExecutive(s: GameState, role: ExecRole, skill?: number): Executive {
  const sk = skill ?? randInt(s, 35, 85);
  return { id: newId(s, 'ex'), role, name: `${pick(s, FIRST_NAMES)} ${pick(s, LAST_NAMES)}`, skill: sk, salary: Math.round((9000 + sk * 260) / 100) * 100, hiredAt: s.time, morale: 75, level: 1 };
}
export function execCandidates(s: GameState, role: ExecRole): Executive[] {
  // deterministic per week so the list doesn't change on every render
  const saved = s.rng, savedId = s.nextId;
  s.rng = (Math.floor(s.time / (7 * DAY)) * 7919 + role.charCodeAt(1) * 104729) | 0;
  const list = [0, 1, 2].map(() => makeExecutive(s, role));
  s.rng = saved; s.nextId = savedId;
  return list;
}

/* ------------------------------------------------------------------ requirements */
export interface Requirements { pilots: Record<string, number>; cabin: number; mechanics: number; ground: number; admin: number; airport: number; research: number; blockHoursWeek: number }
export function requirements(s: GameState, al: Airline): Requirements {
  const req: Requirements = { pilots: {}, cabin: 0, mechanics: 0, ground: 0, admin: 0, airport: 0, research: 0, blockHoursWeek: 0 };
  let departures = 0; let fleet = 0;
  const crewEff = 1 - techBonus(s, al.id, 'crew') - Math.max(0, execSkill(al, 'COO') - 50) / 1000;
  for (const ac of Object.values(s.aircraft)) {
    if (ac.ownerId !== al.id) continue;
    if (ac.status !== 'delivery') fleet++;
    const t = acType(ac);
    req.mechanics += { turboprop: 3, regional: 4, narrowbody: 6, widebody: 10, jumbo: 14, freighter: 8, bizjet: 2, supersonic: 12 }[t.category];
    const seats = ac.cabin.y + ac.cabin.j + ac.cabin.f;
    // the very first aircraft of a family needs a minimum crew pool even if idle
    req.pilots[t.family] = (req.pilots[t.family] ?? 0);
    if (!ac.schedule.length) {
      // keep a nominal crew for unscheduled aircraft so they can be deployed without waiting for recruitment
      req.pilots[t.family] += (35 * 2) / 17;
      req.cabin += (35 * (seats ? Math.max(1, Math.ceil(seats / t.cabinCrewPer)) : 0)) / 18;
    }
    for (const leg of ac.schedule) {
      const blockH = legBlockH(s, ac, leg.from, leg.to);
      const pilots = blockH > 12 ? 4 : blockH > 8 ? 3 : 2;
      const dutyH = blockH + 0.75;                          // briefing, taxi & positioning overhead per sector
      req.pilots[t.family] += (dutyH * pilots) / 17;       // ~17 credited hours per pilot per week (leave, training, reserve included below)
      req.cabin += (dutyH * (seats ? Math.max(1, Math.ceil(seats / t.cabinCrewPer)) : 0)) / 18;
      req.blockHoursWeek += blockH;
      departures++;
    }
  }
  for (const k of Object.keys(req.pilots)) req.pilots[k] = Math.ceil(Math.max(req.pilots[k] * 1.1 * crewEff, 4));
  req.cabin = Math.ceil(req.cabin * 1.1 * crewEff);
  req.mechanics = Math.ceil(req.mechanics * 0.8);
  req.ground = Math.ceil(departures / 10 + al.hubs.length * 4);
  req.admin = Math.ceil(4 + fleet * 2.5);
  let ownedAirportStaff = 0;
  for (const a of Object.values(s.airports)) if (a.ownerId === al.id) ownedAirportStaff += 120 + a.terminalLevel * 60;
  req.airport = ownedAirportStaff;
  req.research = 0;
  return req;
}
const blockCache = new Map<string, number>();
function legBlockH(s: GameState, ac: Aircraft, from: string, to: string): number {
  const k = `${ac.typeId}|${from}|${to}`;
  let v = blockCache.get(k);
  if (v === undefined) { v = legPerformance(null, ac.typeId === undefined ? acType(ac) : acType(ac), from, to).blockMin / 60; blockCache.set(k, v); }
  return v;
}
export function available(p: StaffPool | PilotPool): number {
  const training = 'training' in p ? p.training.reduce((a, t) => a + t.count, 0) : 0;
  return Math.max(0, p.count - training);
}

/** Recompute coverage ratios (cached on the airline). */
export function updateCoverage(s: GameState, al: Airline): Requirements {
  const req = requirements(s, al);
  const cov: Record<string, number> = {};
  for (const [fam, need] of Object.entries(req.pilots)) {
    const p = pilotPool(al, fam);
    cov['pilots:' + fam] = need > 0 ? available(p) / need : 1;
  }
  cov.cabin = req.cabin > 0 ? al.staff.cabin.count / req.cabin : 1;
  cov.mechanics = req.mechanics > 0 ? al.staff.mechanics.count / req.mechanics : 1;
  cov.ground = req.ground > 0 ? al.staff.ground.count / req.ground : 1;
  cov.admin = req.admin > 0 ? al.staff.admin.count / req.admin : 1;
  al.coverage = cov;
  return req;
}

/** Probability that a flight is disrupted by crew availability. */
export function crewCancelRisk(s: GameState, al: Airline, ac: Aircraft): number {
  const fam = acType(ac).family;
  const pc = al.coverage['pilots:' + fam] ?? 1;
  const cc = al.coverage.cabin ?? 1;
  const p = pilotPool(al, fam);
  let risk = 0;
  if (pc < 1) risk += (1 - pc) * 0.45;
  if (cc < 1 && (ac.cabin.y + ac.cabin.j + ac.cabin.f) > 0) risk += (1 - cc) * 0.3;
  risk += Math.max(0, p.fatigue - 70) / 150 + Math.max(0, al.staff.cabin.fatigue - 75) / 250;
  return Math.min(0.95, risk);
}

/* ------------------------------------------------------------------ actions */
export function hire(s: GameState, al: Airline, group: StaffGroup | string, count: number): string | null {
  if (count <= 0 || count > 2000) return 'Invalid count.';
  const isPilot = group.startsWith('pilots:');
  const g: StaffGroup = isPilot ? 'pilots' : (group as StaffGroup);
  const p = isPilot ? pilotPool(al, group.slice(7)) : al.staff[g as Exclude<StaffGroup, 'pilots'>];
  const cost = RECRUIT_COST[g] * count;
  if (al.cash < cost && al.isPlayer) return `Recruitment costs ${fmtM(cost)}.`;
  post(s, al, 'recruitment', -cost, `Recruitment: ${count} ${isPilot ? `${group.slice(7)} pilots` : GROUP_LABEL[g]}`);
  p.hiring.push({ count, arrivesAt: s.time + RECRUIT_DAYS[g] * DAY });
  return null;
}
export function fire(s: GameState, al: Airline, group: StaffGroup | string, count: number): string | null {
  const isPilot = group.startsWith('pilots:');
  const g: StaffGroup = isPilot ? 'pilots' : (group as StaffGroup);
  const p = isPilot ? pilotPool(al, group.slice(7)) : al.staff[g as Exclude<StaffGroup, 'pilots'>];
  const n = Math.min(count, p.count);
  if (n <= 0) return 'Nobody to lay off.';
  const severance = salaryOf(al, g, p.salaryMult) * 3 * n;
  post(s, al, 'salaries', -severance, `Severance: ${n} ${GROUP_LABEL[g]}`);
  p.count -= n;
  p.morale = Math.max(0, p.morale - Math.min(25, (n / Math.max(1, p.count + n)) * 60));
  for (const pp of [al.staff.cabin, al.staff.ground, al.staff.mechanics]) pp.morale = Math.max(0, pp.morale - 2);
  return null;
}
export function trainPilots(s: GameState, al: Airline, from: string, to: string, count: number): string | null {
  const p = pilotPool(al, from);
  if (count <= 0 || count > available(p)) return 'Not enough available pilots in that family.';
  const cost = 35000 * count;
  if (al.cash < cost) return `Type-rating training costs ${fmtM(cost)}.`;
  post(s, al, 'training', -cost, `Type rating conversion ${from} -> ${to} (${count} pilots)`);
  p.training.push({ count, from, until: s.time + 45 * DAY });
  (p.training[p.training.length - 1] as { to?: string }).to = to;
  return null;
}
export function setSalary(al: Airline, group: StaffGroup | string, mult: number): void {
  const m = Math.max(0.7, Math.min(1.6, mult));
  if (group === 'pilots') { for (const p of Object.values(al.staff.pilots)) p.salaryMult = m; return; }
  if (group.startsWith('pilots:')) { pilotPool(al, group.slice(7)).salaryMult = m; return; }
  al.staff[group as Exclude<StaffGroup, 'pilots'>].salaryMult = m;
}
export function hireExecutive(s: GameState, al: Airline, cand: Executive): string | null {
  const signing = cand.salary * 3;
  if (al.cash < signing) return `Signing bonus ${fmtM(signing)} required.`;
  post(s, al, 'recruitment', -signing, `Executive search & signing bonus: ${cand.name} (${cand.role})`);
  al.staff.execs = al.staff.execs.filter((e) => e.role !== cand.role);
  al.staff.execs.push({ ...cand, id: newId(s, 'ex'), hiredAt: s.time });
  return null;
}
export function promoteExecutive(s: GameState, al: Airline, id: string): string | null {
  const e = al.staff.execs.find((x) => x.id === id);
  if (!e) return 'Not found.';
  if (e.level >= 5) return 'Already at maximum level.';
  e.level++; e.skill = Math.min(99, e.skill + 6); e.salary = Math.round(e.salary * 1.18); e.morale = Math.min(100, e.morale + 15);
  post(s, al, 'training', -e.salary, `Executive development programme: ${e.name}`);
  return null;
}
export function execSkill(al: Airline, role: ExecRole): number { return al.staff.execs.find((e) => e.role === role)?.skill ?? 30; }

function allPools(al: Airline): { g: StaffGroup; p: StaffPool; key: string }[] {
  const out: { g: StaffGroup; p: StaffPool; key: string }[] = [];
  for (const [fam, p] of Object.entries(al.staff.pilots)) out.push({ g: 'pilots', p, key: 'pilots:' + fam });
  for (const g of ['cabin', 'mechanics', 'ground', 'admin', 'airport', 'research'] as const) out.push({ g, p: al.staff[g], key: g });
  return out;
}
export function headcount(al: Airline): number { return allPools(al).reduce((a, x) => a + x.p.count, 0) + al.staff.execs.length; }
export function monthlyPayroll(al: Airline): number {
  return allPools(al).reduce((a, x) => a + x.p.count * salaryOf(al, x.g, x.p.salaryMult), 0) + al.staff.execs.reduce((a, e) => a + e.salary, 0);
}

/* ------------------------------------------------------------------ daily processing */
export function crewDaily(s: GameState, al: Airline): void {
  // arrivals & training completion
  for (const { p } of allPools(al)) {
    const arrived = p.hiring.filter((h) => h.arrivesAt <= s.time);
    for (const h of arrived) { p.experience = (p.experience * p.count + 25 * h.count) / Math.max(1, p.count + h.count); p.count += h.count; }
    p.hiring = p.hiring.filter((h) => h.arrivesAt > s.time);
  }
  for (const p of Object.values(al.staff.pilots)) {
    const done = p.training.filter((t) => t.until <= s.time);
    for (const t of done) {
      const to = (t as { to?: string }).to;
      if (to) { p.count -= t.count; pilotPool(al, to).count += t.count; }
    }
    p.training = p.training.filter((t) => t.until > s.time);
  }
  const req = updateCoverage(s, al);
  // salaries (daily accrual)
  const payroll = monthlyPayroll(al) / 30.44;
  post(s, al, 'salaries', -payroll, 'Payroll (daily accrual)');
  // morale & fatigue
  const ceo = (execSkill(al, 'CEO') - 50) / 10;
  const cpo = (execSkill(al, 'CPO') - 50) / 20;
  for (const { p, key } of allPools(al)) {
    const cov = key.startsWith('pilots:') ? al.coverage[key] ?? 1 : al.coverage[key] ?? 1;
    const target = Math.max(0, Math.min(100, 62 + (p.salaryMult - 1) * 90 - Math.max(0, p.fatigue - 40) * 0.5 + ceo + (al.bankrupt ? -30 : 0) + (al.cash < 0 ? -10 : 0)));
    p.morale += (target - p.morale) * 0.05;
    if (cov < 1) p.fatigue = Math.min(100, p.fatigue + (1 - cov) * 8);
    else p.fatigue = Math.max(0, p.fatigue - 6 - cpo);
    p.experience = Math.min(100, p.experience + 0.02);
  }
  // auto HR
  const auto = !al.isPlayer || s.settings.autoHR;
  if (auto && (al.cash > 0 || !al.isPlayer)) {
    for (const [fam, need] of Object.entries(req.pilots)) {
      const p = pilotPool(al, fam);
      const incoming = p.hiring.reduce((a, h) => a + h.count, 0);
      const gap = Math.ceil(need * (al.isPlayer ? 1.06 : 1.15)) - p.count - incoming;
      if (gap > 0) hire(s, al, 'pilots:' + fam, gap);
    }
    for (const g of ['cabin', 'mechanics', 'ground', 'admin', 'airport'] as const) {
      const need = req[g];
      const p = al.staff[g];
      const incoming = p.hiring.reduce((a, h) => a + h.count, 0);
      const gap = Math.ceil(need * (al.isPlayer ? 1.05 : 1.12)) - p.count - incoming;
      if (gap > 0) hire(s, al, g, gap);
    }
    if (!al.isPlayer) for (const role of ['CEO', 'COO', 'CFO'] as ExecRole[]) if (!al.staff.execs.some((e) => e.role === role)) al.staff.execs.push(makeExecutive(s, role));
  }
}
export function crewMonthly(s: GameState, al: Airline): void {
  // turnover
  for (const { g, p } of allPools(al)) {
    const rate = 0.004 + (p.morale < 60 ? (60 - p.morale) / 100 * 0.06 : 0);
    const leavers = Math.floor(p.count * rate + rand(s));
    if (leavers > 0 && p.count > 0) {
      p.count = Math.max(0, p.count - Math.min(leavers, p.count));
      if (al.isPlayer && leavers >= 3) addNews(s, 'airline', `${leavers} ${GROUP_LABEL[g].toLowerCase()} resigned`, `Morale ${Math.round(p.morale)}%. Consider salary adjustments.`, 1, al.id);
    }
  }
  for (const e of al.staff.execs) e.morale = Math.max(30, Math.min(100, e.morale + (rand(s) - 0.5) * 6));
}

/** Labour negotiations - returns a demand that becomes a player decision. */
export function laborCheck(s: GameState, al: Airline): { group: StaffGroup; raisePct: number } | null {
  if (s.time < al.staff.nextNegotiation) return null;
  al.staff.nextNegotiation = s.time + 365 * DAY;
  const pools = allPools(al).filter((x) => x.p.count >= 10);
  if (!pools.length) return null;
  const worst = pools.sort((a, b) => a.p.morale - b.p.morale)[0];
  const raise = Math.max(2, Math.round((3 + s.world.economy.inflation * 100 + Math.max(0, 65 - worst.p.morale) * 0.25) * 10) / 10);
  return { group: worst.g, raisePct: raise };
}
