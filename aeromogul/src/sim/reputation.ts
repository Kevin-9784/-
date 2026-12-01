/** Reputation metrics and marketing campaigns. */
import type { Airline, Campaign, GameState } from './types';
import { acType, comfortScore } from './perf';
import { techBonus } from './research';
import { post, fmtM } from './finance';
import { newId } from './rng';
import { DAY } from './time';
import { execSkill } from './crew';

export function overallReputation(r: Airline['reputation']): number {
  return r.safety * 0.18 + r.service * 0.14 + r.reliability * 0.12 + r.punctuality * 0.16 + r.satisfaction * 0.18 + r.awareness * 0.1 + r.loyalty * 0.12;
}

export function reputationDaily(s: GameState, al: Airline): void {
  const r = al.reputation;
  const ro = al.rolling;
  // punctuality follows rolling on-time rate
  r.punctuality += (ro.onTimeRate * 100 - r.punctuality) * 0.06;
  // reliability: tech incidents per 100 flights (decaying count)
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === al.id && a.status !== 'delivery');
  const flightsPerDay = Math.max(1, fleet.reduce((a, x) => a + x.schedule.length, 0) / 7);
  const incidentRate = ro.techIncidents / Math.max(1, flightsPerDay * 30) * 100;
  r.reliability += (Math.max(20, 96 - incidentRate * 9) - r.reliability) * 0.04;
  ro.techIncidents *= 0.967;
  // safety recovers slowly toward a ceiling set by research, fleet age & condition, chief pilot
  const avgAge = fleet.length ? fleet.reduce((a, x) => a + (s.time - x.builtAt) / (365.25 * DAY), 0) / fleet.length : 5;
  const avgCond = fleet.length ? fleet.reduce((a, x) => a + x.condition, 0) / fleet.length : 90;
  const safetyCap = Math.min(100, 78 + techBonus(s, al.id, 'safety') + (avgCond - 70) * 0.25 - Math.max(0, avgAge - 15) * 0.5 + (execSkill(al, 'CPO') - 50) * 0.08);
  r.safety += (safetyCap - r.safety) * 0.02;
  // service from cabin product & crew morale
  const comfort = fleet.length ? fleet.reduce((a, x) => a + comfortScore(x.cabin, 'y'), 0) / fleet.length : 50;
  const svcTarget = Math.min(100, comfort * 0.6 + al.staff.cabin.morale * 0.35 + techBonus(s, al.id, 'satisfaction') + 8);
  r.service += (svcTarget - r.service) * 0.03;
  // satisfaction from rolling per-flight satisfaction
  r.satisfaction += (ro.satisfaction - r.satisfaction) * 0.08;
  // complaints decay
  ro.complaints *= 0.95;
  // awareness: marketing spend vs size, exposure from flights, decay
  const size = Math.max(1, fleet.length);
  let spend = al.marketingBudget;
  for (const c of al.campaigns) if (c.kind !== 'route' && s.time < c.endAt) spend += c.budgetPerDay;
  const mktEff = (1 + techBonus(s, al.id, 'marketing')) * (1 + (execSkill(al, 'CCO') - 50) / 200);
  const awarenessTarget = Math.min(98, 18 + 12 * Math.log10(1 + flightsPerDay * 7) + 16 * Math.log10(1 + (spend * mktEff) / (size * 150)));
  r.awareness += (awarenessTarget - r.awareness) * 0.02;
  // loyalty
  const members = al.loyalty.enabled ? Math.min(30, Math.log10(1 + al.loyalty.members) * 5) : 0;
  r.loyalty += (Math.min(100, r.satisfaction * 0.6 + members + 5) - r.loyalty) * 0.01;
  for (const k of ['safety', 'service', 'reliability', 'punctuality', 'satisfaction', 'awareness', 'loyalty'] as const) r[k] = Math.max(0, Math.min(100, r[k]));
  r.overall = overallReputation(r);
  // marketing spending
  if (al.marketingBudget > 0) post(s, al, 'marketing', -al.marketingBudget, 'Brand marketing (daily budget)');
  for (const c of al.campaigns) if (s.time < c.endAt) post(s, al, 'marketing', -c.budgetPerDay, `Campaign: ${c.label}`, c.id);
  al.campaigns = al.campaigns.filter((c) => s.time < c.endAt);
  // route marketing boosts
  for (const rt of Object.values(s.routes)) if (rt.airlineId === al.id) {
    const c = al.campaigns.find((x) => x.kind === 'route' && x.target === rt.id);
    rt.marketingBoost = c ? c.effect : rt.marketingBoost * 0.9;
  }
  if (al.loyalty.enabled) {
    const cost = al.loyalty.members * al.loyalty.costPerPax / 30;
    post(s, al, 'marketing', -cost, 'Loyalty programme operating cost');
  }
}

export function campaignEffect(s: GameState, al: Airline, kind: Campaign['kind'], budgetPerDay: number): number {
  const mktEff = (1 + techBonus(s, al.id, 'marketing')) * (1 + (execSkill(al, 'CCO') - 50) / 200);
  const scale = kind === 'route' ? 2500 : kind === 'regional' ? 8000 : 25000;
  return Math.min(0.6, 0.12 * Math.log(1 + budgetPerDay / scale) * mktEff * (kind === 'sale' ? 1.3 : 1));
}
export function launchCampaign(s: GameState, al: Airline, kind: Campaign['kind'], target: string, budgetPerDay: number, days: number, label?: string): Campaign | string {
  if (budgetPerDay <= 0 || days < 1 || days > 365) return 'Invalid budget or duration.';
  if (al.cash < budgetPerDay * Math.min(days, 7)) return 'Insufficient cash for the first week of the campaign.';
  const effect = campaignEffect(s, al, kind, budgetPerDay);
  const c: Campaign = { id: newId(s, 'cp'), kind, target, budgetPerDay, startAt: s.time, endAt: s.time + days * DAY, label: label ?? `${kind} campaign ${target}`, effect };
  al.campaigns.push(c);
  if (kind === 'sale') {
    // fare sale: temporary demand boost but lower yields handled by price multipliers on the targeted routes
  }
  return c;
}
export function campaignCost(c: Campaign): string { return `${fmtM(c.budgetPerDay)}/day`; }
export { acType };
