/** Technology tree: research projects that unlock measurable bonuses. */
import type { GameState } from './types';

export type TechEffectKey =
  | 'fuel' | 'turnaround' | 'maint' | 'reliability' | 'demand' | 'satisfaction' | 'pricing' | 'crew' | 'cargo' | 'marketing'
  | 'range' | 'delay' | 'safety' | 'emissions' | 'airportRev' | 'researchSpeed' | 'ancillary' | 'connect';
export interface Tech {
  id: string; name: string; category: string; costM: number; days: number; prereqs: string[];
  effects: Partial<Record<TechEffectKey, number>>; unlock?: string; description: string; minStaff: number;
}

const T = (id: string, name: string, category: string, costM: number, days: number, prereqs: string[], effects: Tech['effects'], description: string, unlock?: string, minStaff = 5): Tech =>
  ({ id, name, category, costM, days, prereqs, effects, description, unlock, minStaff });

export const TECHS: Tech[] = [
  T('fuel1', 'Fuel-efficient flight planning', 'Fuel efficiency', 2, 30, [], { fuel: 0.02 }, 'Optimised routings and altitude profiles.'),
  T('fuel2', 'Cost index optimisation', 'Fuel efficiency', 5, 60, ['fuel1'], { fuel: 0.03 }, 'Balances time and fuel costs per flight.'),
  T('fuel3', 'Single-engine taxi & APU discipline', 'Fuel efficiency', 3, 45, ['fuel1'], { fuel: 0.015, emissions: 0.01 }, 'Ground fuel saving procedures.'),
  T('fuel4', 'Weight reduction programme', 'Fuel efficiency', 8, 90, ['fuel2'], { fuel: 0.025 }, 'Lighter galleys, seats and paperless cockpits.'),
  T('ops1', 'Turnaround process redesign', 'Turnaround efficiency', 3, 40, [], { turnaround: 0.08 }, 'Parallel boarding, cleaning and catering.'),
  T('ops2', 'Digital ground coordination', 'Aircraft operations', 6, 60, ['ops1'], { turnaround: 0.07, delay: 0.1 }, 'Real-time ground handling coordination.'),
  T('ops3', 'Airport collaborative decision making', 'Aircraft operations', 10, 90, ['ops2'], { delay: 0.15 }, 'Share data with airports and ATC to reduce delays.'),
  T('acops1', 'Extended range operations (ETOPS)', 'Aircraft operations', 4, 60, [], { range: 0.03 }, 'Fly more direct over-water routings.'),
  T('mx1', 'Reliability engineering program', 'Maintenance', 4, 45, [], { reliability: 0.15 }, 'Track defects and fix root causes.'),
  T('mx2', 'Predictive maintenance analytics', 'Maintenance', 12, 100, ['mx1', 'dig1'], { reliability: 0.2, maint: 0.08 }, 'Sensor data predicts failures before they happen.'),
  T('mx3', 'Component pooling agreements', 'Maintenance', 6, 60, ['mx1'], { maint: 0.07 }, 'Share rotable spares with MRO partners.'),
  T('svc1', 'Service training academy', 'Passenger service', 2, 30, [], { satisfaction: 3 }, 'Better trained crew means happier passengers.'),
  T('svc2', 'Premium cabin product design', 'Customer experience', 8, 80, ['svc1'], { satisfaction: 3, demand: 0.02 }, 'Distinctive premium seats and lounges.'),
  T('svc3', 'Digital customer experience', 'Customer experience', 6, 60, ['dig1'], { satisfaction: 2, ancillary: 0.1 }, 'App, self-service rebooking, bag tracking.'),
  T('mkt1', 'Brand analytics', 'Marketing', 2, 30, [], { marketing: 0.15 }, 'Measure campaign effectiveness.'),
  T('mkt2', 'Targeted digital marketing', 'Marketing', 5, 60, ['mkt1'], { marketing: 0.2 }, 'Reach the right travellers.'),
  T('mkt3', 'Partnership marketing', 'Marketing', 6, 75, ['mkt2'], { demand: 0.02 }, 'Hotel, card and travel partnerships.'),
  T('rm1', 'Fare class management', 'Revenue management', 3, 45, [], { pricing: 0.03 }, 'Multiple booking classes capture willingness to pay.'),
  T('rm2', 'Dynamic pricing engine', 'Revenue management', 10, 90, ['rm1', 'dig1'], { pricing: 0.04 }, 'Prices respond to demand in real time.', 'ai_pricing'),
  T('rm3', 'Ancillary revenue program', 'Revenue management', 4, 45, ['rm1'], { ancillary: 0.25 }, 'Seat selection, bags, upgrades.'),
  T('crew1', 'Crew scheduling optimiser', 'Crew operations', 4, 50, [], { crew: 0.06 }, 'Fewer crew needed for the same schedule.'),
  T('crew2', 'Fatigue risk management', 'Crew operations', 5, 60, ['crew1'], { crew: 0.04, safety: 3 }, 'Data-driven rostering limits fatigue.'),
  T('cargo1', 'Cargo revenue management', 'Cargo', 3, 45, [], { cargo: 0.08 }, 'Better cargo yields.'),
  T('cargo2', 'Cold chain & pharma handling', 'Logistics', 7, 75, ['cargo1'], { cargo: 0.1 }, 'High-value temperature controlled cargo.'),
  T('cargo3', 'E-commerce logistics integration', 'Logistics', 9, 90, ['cargo2', 'dig1'], { cargo: 0.1 }, 'Direct integration with e-commerce shippers.'),
  T('apt1', 'Terminal efficiency design', 'Airport infrastructure', 5, 60, [], { airportRev: 0.1 }, 'More retail revenue from owned airports.'),
  T('apt2', 'Hub connection banking', 'Airport infrastructure', 6, 60, ['ops1'], { connect: 0.2 }, 'Timed connection waves at hubs.'),
  T('saf1', 'Safety management system', 'Safety', 3, 40, [], { safety: 5, reliability: 0.05 }, 'Proactive hazard identification.'),
  T('saf2', 'Advanced flight data monitoring', 'Safety', 7, 70, ['saf1', 'dig1'], { safety: 5, fuel: 0.01 }, 'Analyse every flight for risks.'),
  T('sust1', 'Carbon management', 'Sustainability', 3, 40, [], { emissions: 0.05 }, 'Measure and reduce emissions.'),
  T('sust2', 'Electric ground equipment', 'Sustainability', 5, 60, ['sust1'], { emissions: 0.03, turnaround: 0.02 }, 'Electric tugs and ground power.'),
  T('sust3', 'Sustainable aviation fuel blending', 'Sustainability', 15, 120, ['sust1'], { emissions: 0.15 }, 'Blend SAF to reduce carbon costs.'),
  T('sust4', 'Hydrogen operations readiness', 'Sustainability', 40, 240, ['sust3', 'saf2'], {}, 'Unlocks hydrogen-electric aircraft (fictional M-70H).', 'hydrogen_ops', 15),
  T('dig1', 'Cloud operations platform', 'Digital systems', 5, 60, [], { delay: 0.05 }, 'Modern IT backbone.'),
  T('dig2', 'Data lake & business intelligence', 'Digital systems', 6, 60, ['dig1'], { researchSpeed: 0.15 }, 'Faster research and better decisions.'),
  T('ai1', 'AI demand forecasting', 'AI management', 10, 90, ['dig2'], { demand: 0.02, pricing: 0.02 }, 'Machine learning demand forecasts.'),
  T('ai2', 'AI operations control', 'AI management', 15, 120, ['ai1', 'ops2'], { delay: 0.15, crew: 0.04 }, 'Automated disruption recovery.'),
  T('ss1', 'Supersonic operations certification', 'Aircraft operations', 50, 300, ['acops1', 'saf2'], {}, 'Unlocks supersonic aircraft operations.', 'supersonic_ops', 20),
];
export const TECH_BY_ID: Record<string, Tech> = Object.fromEntries(TECHS.map((t) => [t.id, t]));

const AI_BASE: Partial<Record<TechEffectKey, number>> = { fuel: 0.03, turnaround: 0.05, maint: 0.04, reliability: 0.1, delay: 0.05, crew: 0.03, pricing: 0.02 };

const bonusCache = new Map<string, number>();
let bonusCacheVersion = '';
export function techBonus(s: GameState, airlineId: string, key: TechEffectKey): number {
  if (airlineId !== s.playerId) {
    const al = s.airlines[airlineId];
    const k = (AI_BASE[key] ?? 0) * (s.settings.aiDifficulty ?? 1);
    return al ? k : 0;
  }
  const ver = Object.keys(s.research.completed).join(',');
  if (ver !== bonusCacheVersion) { bonusCache.clear(); bonusCacheVersion = ver; }
  const hit = bonusCache.get(key);
  if (hit !== undefined) return hit;
  let v = 0;
  for (const id of Object.keys(s.research.completed)) v += TECH_BY_ID[id]?.effects[key] ?? 0;
  bonusCache.set(key, v);
  return v;
}
export function hasUnlock(s: GameState, airlineId: string, unlock: string): boolean {
  if (airlineId !== s.playerId) return false;
  return Object.keys(s.research.completed).some((id) => TECH_BY_ID[id]?.unlock === unlock);
}
export function techAvailable(s: GameState, id: string): boolean {
  const t = TECH_BY_ID[id];
  if (!t || s.research.completed[id] || s.research.active.some((a) => a.id === id)) return false;
  return t.prereqs.every((p) => s.research.completed[p]);
}
export function maxConcurrentResearch(s: GameState): number {
  const staff = s.airlines[s.playerId].staff.research.count;
  return Math.min(3, 1 + Math.floor(staff / 25));
}
export function researchSpeedFactor(s: GameState): number {
  const staff = s.airlines[s.playerId].staff.research.count;
  const n = Math.max(1, s.research.active.length);
  return Math.min(1.6, 0.35 + staff / (12 * n)) * (1 + techBonus(s, s.playerId, 'researchSpeed'));
}
