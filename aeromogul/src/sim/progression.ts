/** Long-term progression: tiers & unlocks, achievements (incl. hidden), milestones, challenges and crisis missions. */
import type { Challenge, GameState } from './types';
import { airlineMetrics, regionalShare } from './analytics';
import { addNews } from './news';
import { post, fmtM } from './finance';
import { DAY } from './time';
import { newId, pick, randInt } from './rng';
import { COUNTRIES } from '../data/countries';
import { ap } from './world';

export const TIERS = [
  { tier: 1, name: 'Startup', min: 0, unlocks: ['Routes, leasing, used aircraft, charters'] },
  { tier: 2, name: 'Regional carrier', min: 30, unlocks: ['Manufacturer loyalty discount 1%', 'More hubs'] },
  { tier: 3, name: 'National carrier', min: 45, unlocks: ['Foreign subsidiaries (AOCs)', 'Alliance membership', 'Manufacturer discount 2%'] },
  { tier: 4, name: 'International carrier', min: 60, unlocks: ['Airport acquisition', 'Found your own alliance', 'Manufacturer discount 3%'] },
  { tier: 5, name: 'Global carrier', min: 75, unlocks: ['Build brand-new airports', 'Manufacturer discount 4%'] },
  { tier: 6, name: 'Aviation empire', min: 90, unlocks: ['Prestige: all opportunities unlocked'] },
];

export function progressionScore(s: GameState): number {
  const al = s.airlines[s.playerId];
  const m = airlineMetrics(s, al);
  const fleetPts = Math.min(25, 6 * Math.log(1 + m.fleet));
  const paxPts = Math.min(25, 2.3 * Math.log(1 + m.paxYear / 1000));
  const revPts = Math.min(20, 2 * Math.log(1 + Math.max(0, m.revenue365) / 1e6));
  const repPts = Math.max(0, Math.min(20, (al.reputation.overall - 40) / 3));
  const netPts = Math.min(10, m.countries * 0.8 + m.continents * 0.5);
  const aptPts = Math.min(5, m.airportsOwned * 2.5);
  return Math.round((fleetPts + paxPts + revPts + repPts + netPts + aptPts) * 0.85);
}

interface AchDef { id: string; name: string; desc: string; hidden?: boolean; check: (s: GameState) => boolean }
const pm = (s: GameState) => airlineMetrics(s, s.airlines[s.playerId]);
export const ACHIEVEMENTS: AchDef[] = [
  { id: 'first_route', name: 'Wheels up', desc: 'Open your first route.', check: (s) => Object.values(s.routes).some((r) => r.airlineId === s.playerId) },
  { id: 'first_flight', name: 'First revenue flight', desc: 'Complete your first passenger flight.', check: (s) => s.airlines[s.playerId].stats.flightsTotal >= 1 },
  { id: 'first_profit_day', name: 'In the black', desc: 'Make an operating profit on a single day.', check: (s) => s.airlines[s.playerId].finance.daily.some((d) => d.profit > 0 && d.flights > 0) },
  { id: 'intl', name: 'Going international', desc: 'Operate your first international route.', check: (s) => Object.values(s.routes).some((r) => r.airlineId === s.playerId && ap(r.a).country !== ap(r.b).country) },
  { id: 'continent', name: 'Intercontinental', desc: 'Connect two different world regions.', check: (s) => Object.values(s.routes).some((r) => r.airlineId === s.playerId && COUNTRIES[ap(r.a).country]?.region !== COUNTRIES[ap(r.b).country]?.region) },
  { id: 'fleet10', name: 'Fleet of ten', desc: 'Operate 10 aircraft.', check: (s) => pm(s).fleet >= 10 },
  { id: 'fleet50', name: 'Fleet of fifty', desc: 'Operate 50 aircraft.', check: (s) => pm(s).fleet >= 50 },
  { id: 'fleet100', name: 'Centurion', desc: 'Operate 100 aircraft.', check: (s) => pm(s).fleet >= 100 },
  { id: 'pax100k', name: '100,000 passengers', desc: 'Carry 100,000 passengers in total.', check: (s) => s.airlines[s.playerId].stats.paxTotal >= 100000 },
  { id: 'pax1m', name: 'Million miler', desc: 'Reach 1 million annual passengers.', check: (s) => pm(s).paxYear >= 1e6 },
  { id: 'pax10m', name: 'Mass transit', desc: 'Reach 10 million annual passengers.', check: (s) => pm(s).paxYear >= 1e7 },
  { id: 'rev100m', name: 'Nine figures', desc: 'Earn $100M revenue in 12 months.', check: (s) => pm(s).revenue365 >= 1e8 },
  { id: 'rev1b', name: 'Billion-dollar airline', desc: 'Earn $1B revenue in 12 months.', check: (s) => pm(s).revenue365 >= 1e9 },
  { id: 'profit_year', name: 'Profitable year', desc: 'Achieve a positive net result over 12 months (after 1 year).', check: (s) => s.airlines[s.playerId].finance.daily.length >= 365 && pm(s).profit365 > 0 },
  { id: 'punctual95', name: 'Clockwork', desc: 'Maintain a 95% punctuality rating.', check: (s) => s.airlines[s.playerId].reputation.punctuality >= 95 },
  { id: 'rep80', name: 'Household name', desc: 'Reach an overall reputation of 80.', check: (s) => s.airlines[s.playerId].reputation.overall >= 80 },
  { id: 'cargo_div', name: 'Cargo division', desc: 'Earn $1M cargo revenue in 30 days.', check: (s) => s.airlines[s.playerId].finance.daily.slice(-30).reduce((a, d) => a + (d.byCat.cargo ?? 0), 0) >= 1e6 },
  { id: 'freighter', name: 'Main deck', desc: 'Operate a dedicated freighter.', check: (s) => Object.values(s.aircraft).some((a) => a.ownerId === s.playerId && a.typeId.match(/F$|BCF|PCF|332F|748F|77F|35F|778F|AT7F/) !== null) },
  { id: 'hub3', name: 'Hub and spoke', desc: 'Operate three hubs.', check: (s) => s.airlines[s.playerId].hubs.length >= 3 },
  { id: 'alliance', name: 'Better together', desc: 'Join or found an alliance.', check: (s) => !!s.airlines[s.playerId].allianceId },
  { id: 'airport', name: 'Landlord', desc: 'Own an airport.', check: (s) => pm(s).airportsOwned >= 1 },
  { id: 'research5', name: 'Innovator', desc: 'Complete 5 research projects.', check: (s) => Object.keys(s.research.completed).length >= 5 },
  { id: 'research_all', name: 'Technology leader', desc: 'Complete every research project.', check: (s) => Object.keys(s.research.completed).length >= 38 },
  { id: 'countries10', name: 'Globetrotter', desc: 'Serve 10 countries.', check: (s) => pm(s).countries >= 10 },
  { id: 'regional_leader', name: 'Regional champion', desc: 'Become the largest airline (by passengers) in your home region.', check: (s) => { const r = regionalShare(s, COUNTRIES[s.airlines[s.playerId].homeCountry]?.region ?? 'EU'); return r[0]?.id === s.playerId && r[0].share > 0.2; } },
  { id: 'debt_free', name: 'Debt free', desc: 'Repay all loans after having borrowed.', hidden: true, check: (s) => { const al = s.airlines[s.playerId]; return al.loans.length === 0 && al.finance.ledger.some((t) => t.cat === 'loan_repay') && al.cash > 0; } },
  { id: 'survive_fuel', name: 'Fuel crisis survivor', desc: 'Stay solvent through a fuel crisis.', hidden: true, check: (s) => s.world.eventHistory.some((e) => e.type === 'fuel_crisis' && s.time - e.t > 120 * DAY) && s.airlines[s.playerId].cash > 0 },
  { id: 'survive_pandemic', name: 'Unsinkable', desc: 'Survive a global health emergency.', hidden: true, check: (s) => s.world.eventHistory.some((e) => e.type === 'pandemic' && s.time - e.t > 200 * DAY) && s.airlines[s.playerId].cash > 0 },
  { id: 'competitor_bust', name: 'Last one standing', desc: 'Outlast a competitor that goes bankrupt.', hidden: true, check: (s) => Object.values(s.airlines).some((a) => a.bankrupt && !a.isPlayer) },
  { id: 'a380', name: 'Superjumbo', desc: 'Operate an A380.', hidden: true, check: (s) => Object.values(s.aircraft).some((a) => a.ownerId === s.playerId && a.typeId === 'A388') },
  { id: 'supersonic', name: 'Faster than sound', desc: 'Operate a supersonic airliner.', hidden: true, check: (s) => Object.values(s.aircraft).some((a) => a.ownerId === s.playerId && a.typeId === 'OVRT') },
  { id: 'ten_years', name: 'Decade in the sky', desc: 'Run your airline for 10 years.', check: (s) => s.time - s.airlines[s.playerId].foundedAt > 3652 * DAY },
];

/* ------------------------------------------------------------------ challenges */
interface ChallengeTpl { metric: string; title: (t: number) => string; desc: string; target: (s: GameState) => number; days: number; reward: (s: GameState) => Challenge['reward'] }
export function metricValue(s: GameState, metric: string): number {
  const al = s.airlines[s.playerId];
  const m = airlineMetrics(s, al);
  switch (metric) {
    case 'lf30': return m.lf;
    case 'punctuality': return al.reputation.punctuality;
    case 'fleet': return m.fleet;
    case 'routes': return m.routes;
    case 'profit30': return m.profit30;
    case 'pax30': return m.pax30;
    case 'reputation': return al.reputation.overall;
    case 'cash': return al.cash;
    case 'countries': return m.countries;
    default: return 0;
  }
}
const CHALLENGES: ChallengeTpl[] = [
  { metric: 'lf30', title: (t) => `Fill the cabins: ${Math.round(t * 100)}% load factor`, desc: 'Reach the target 30-day average load factor before the deadline.', target: (s) => Math.min(0.92, Math.max(0.7, metricValue(s, 'lf30') + 0.06)), days: 45, reward: (s) => ({ cash: 1e6 * s.progression.tier, reputation: 1 }) },
  { metric: 'punctuality', title: (t) => `On-time performance ${Math.round(t)}%`, desc: 'Raise your punctuality rating to the target.', target: (s) => Math.min(96, metricValue(s, 'punctuality') + 5), days: 60, reward: () => ({ reputation: 3 }) },
  { metric: 'routes', title: (t) => `Network growth: ${t} routes`, desc: 'Operate the target number of routes.', target: (s) => metricValue(s, 'routes') + randIntS(s, 2, 4), days: 60, reward: (s) => ({ cash: 2e6 * s.progression.tier }) },
  { metric: 'pax30', title: (t) => `Carry ${Math.round(t).toLocaleString()} passengers in 30 days`, desc: 'Grow monthly passenger volume.', target: (s) => Math.max(5000, Math.round(metricValue(s, 'pax30') * 1.25)), days: 60, reward: (s) => ({ cash: 1.5e6 * s.progression.tier, reputation: 1 }) },
  { metric: 'profit30', title: (t) => `Monthly profit of ${fmtM(t)}`, desc: 'Reach the target 30-day net profit.', target: (s) => Math.max(500000, metricValue(s, 'profit30') * 1.3 + 500000), days: 90, reward: (s) => ({ cash: 3e6 * s.progression.tier }) },
  { metric: 'countries', title: (t) => `Serve ${t} countries`, desc: 'Expand your network internationally.', target: (s) => metricValue(s, 'countries') + 2, days: 120, reward: (s) => ({ cash: 2.5e6 * s.progression.tier, reputation: 2 }) },
];
function randIntS(s: GameState, a: number, b: number) { return randInt(s, a, b); }

export function offerChallenges(s: GameState): void {
  const offered = s.challenges.filter((c) => c.status === 'offered' || c.status === 'active');
  if (offered.length >= 4) return;
  const tpl = pick(s, CHALLENGES);
  if (offered.some((c) => c.metric === tpl.metric)) return;
  const target = tpl.target(s);
  s.challenges.push({ id: newId(s, 'ch'), title: tpl.title(target), description: tpl.desc, metric: tpl.metric, target, startValue: metricValue(s, tpl.metric), startAt: s.time, endAt: s.time + tpl.days * DAY, reward: tpl.reward(s), status: 'offered', kind: 'timed' });
}
export function crisisMission(s: GameState, title: string, days: number): void {
  s.challenges.push({ id: newId(s, 'ch'), title: `Crisis: ${title}`, description: `Keep cash positive for ${days} days while the crisis lasts.`, metric: 'cash', target: 0, startValue: metricValue(s, 'cash'), startAt: s.time, endAt: s.time + days * DAY, reward: { cash: 5e6, reputation: 3 }, status: 'active', kind: 'crisis' });
}
export function acceptChallenge(s: GameState, id: string): void {
  const c = s.challenges.find((x) => x.id === id);
  if (c && c.status === 'offered') { c.status = 'active'; c.startAt = s.time; c.endAt = s.time + (c.endAt - c.startAt); }
}

export function progressionDaily(s: GameState): void {
  const al = s.airlines[s.playerId];
  // achievements
  const have = new Set(s.achievements.map((a) => a.id));
  for (const a of ACHIEVEMENTS) {
    if (have.has(a.id)) continue;
    let ok = false;
    try { ok = a.check(s); } catch { ok = false; }
    if (ok) {
      s.achievements.push({ id: a.id, unlockedAt: s.time });
      addNews(s, 'achievement', `Achievement unlocked: ${a.name}`, a.desc, 2, al.id);
    }
  }
  // tiers
  const score = progressionScore(s);
  s.progression.score = score;
  const tier = [...TIERS].reverse().find((t) => score >= t.min)?.tier ?? 1;
  if (tier > s.progression.tier) {
    s.progression.tier = tier;
    const T = TIERS[tier - 1];
    s.progression.milestones[`tier${tier}`] = s.time;
    addNews(s, 'achievement', `Promoted to ${T.name}`, `New opportunities: ${T.unlocks.join(', ')}.`, 3, al.id);
  }
  // challenges
  for (const c of s.challenges) {
    if (c.status === 'offered' && s.time > c.endAt) c.status = 'failed';
    if (c.status !== 'active') continue;
    const v = metricValue(s, c.metric);
    if (c.kind === 'crisis') {
      if (v < c.target) { c.status = 'failed'; addNews(s, 'player', `Crisis mission failed: ${c.title}`, 'Cash fell below zero.', 2, al.id); }
      else if (s.time >= c.endAt) complete(s, c);
      continue;
    }
    if (v >= c.target) complete(s, c);
    else if (s.time > c.endAt) { c.status = 'failed'; addNews(s, 'player', `Challenge expired: ${c.title}`, 'Target not reached in time.', 1, al.id); }
  }
  s.challenges = s.challenges.filter((c) => !((c.status === 'failed' || c.status === 'completed') && s.time - c.endAt > 60 * DAY));
}
function complete(s: GameState, c: Challenge): void {
  const al = s.airlines[s.playerId];
  c.status = 'completed';
  if (c.reward.cash) post(s, al, 'other_income', c.reward.cash, `Challenge reward: ${c.title}`);
  if (c.reward.reputation) al.reputation.awareness = Math.min(100, al.reputation.awareness + c.reward.reputation * 2);
  addNews(s, 'achievement', `Challenge completed: ${c.title}`, `Reward: ${c.reward.cash ? fmtM(c.reward.cash) : ''}${c.reward.reputation ? ` +${c.reward.reputation} reputation` : ''}`, 2, al.id);
}
