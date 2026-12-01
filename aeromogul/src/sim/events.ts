/** Dynamic world events with cascading effects and player decisions. */
import { AIRCRAFT_LIST } from '../data/aircraft';
import { COUNTRIES, REGIONS, type RegionId, countryName } from '../data/countries';
import type { ActiveEvent, Airline, Decision, GameState } from './types';
import { chance, newId, pick, rand, randInt, weightedPick } from './rng';
import { DAY, HOUR } from './time';
import { addNews } from './news';
import { allAirports, category } from './world';
import { post, fmtM, takeLoan } from './finance';
import { setSalary } from './crew';
import { acType } from './perf';

interface EventTemplate {
  type: string; weight: number; minGapDays: number;
  make: (s: GameState) => ActiveEvent | null;
}
const regionIds = Object.keys(REGIONS) as RegionId[];
function ev(s: GameState, type: string, title: string, description: string, days: number, scope: ActiveEvent['scope'], effects: ActiveEvent['effects'], severity = 1): ActiveEvent {
  return { id: newId(s, 'ev'), type, title, description, startAt: s.time, endAt: s.time + days * DAY, scope, effects, severity };
}

const TEMPLATES: EventTemplate[] = [
  { type: 'recession', weight: 1.2, minGapDays: 400, make: (s) => {
    const region = pick(s, regionIds);
    const global = chance(s, 0.3);
    return ev(s, 'recession', global ? 'Global economic downturn' : `Recession in ${REGIONS[region].name}`,
      'Consumer confidence falls; business travel budgets are cut. Expect weaker demand and pressure on yields.',
      randInt(s, 120, 300), global ? { global: true } : { region }, { economy: global ? 0.9 : 0.85, demand: global ? 0.92 : 0.88 }, 2);
  } },
  { type: 'boom', weight: 1.4, minGapDays: 200, make: (s) => {
    const region = pick(s, regionIds);
    return ev(s, 'boom', `Economic boom in ${REGIONS[region].name}`, 'Strong growth lifts both leisure and business travel.', randInt(s, 120, 360), { region }, { economy: 1.08, demand: 1.08 }, 1);
  } },
  { type: 'fuel_crisis', weight: 0.9, minGapDays: 365, make: (s) => ev(s, 'fuel_crisis', 'Oil supply shock', 'Supply disruptions send crude and jet fuel prices sharply higher.', randInt(s, 60, 180), { global: true }, { fuel: 1.45 + rand(s) * 0.3, economy: 0.97 }, 3) },
  { type: 'fuel_glut', weight: 0.8, minGapDays: 300, make: (s) => ev(s, 'fuel_glut', 'Oil price slump', 'Oversupply pushes fuel prices down.', randInt(s, 60, 150), { global: true }, { fuel: 0.75 }, 1) },
  { type: 'pandemic', weight: 0.12, minGapDays: 2000, make: (s) => ev(s, 'pandemic', 'Global health emergency', 'Travel restrictions and fear of infection collapse passenger demand worldwide. Cargo demand rises.', randInt(s, 90, 240), { global: true }, { demand: 0.45, cargo: 1.3, economy: 0.9 }, 3) },
  { type: 'conflict', weight: 0.35, minGapDays: 500, make: (s) => {
    const cands = Object.values(COUNTRIES).filter((c) => c.open < 0.5);
    const c = pick(s, cands);
    return ev(s, 'conflict', `Armed conflict involving ${c.name}`, `Airspace closures and travel warnings for ${c.name}. Flights to and from the country are suspended.`, randInt(s, 60, 240), { country: c.code }, { demand: 0.2, closure: true }, 3);
  } },
  { type: 'instability', weight: 0.6, minGapDays: 200, make: (s) => {
    const c = pick(s, Object.values(COUNTRIES).filter((x) => x.open < 0.65));
    return ev(s, 'instability', `Political unrest in ${c.name}`, 'Protests and uncertainty deter visitors.', randInt(s, 30, 120), { country: c.code }, { demand: 0.75, tourism: 0.7 }, 2);
  } },
  { type: 'airport_strike', weight: 1.5, minGapDays: 20, make: (s) => {
    const a = pick(s, allAirports().filter((x) => category(x) >= 5));
    const days = randInt(s, 1, 3);
    s.airports[a.id].strikeUntil = s.time + days * DAY;
    return ev(s, 'airport_strike', `Strike at ${a.name}`, `Airport workers walk out for ${days} day(s). Departures and arrivals at ${a.id} are cancelled.`, days, { airport: a.id }, { delay: 1 }, 2);
  } },
  { type: 'weather_disaster', weight: 1.0, minGapDays: 30, make: (s) => {
    const a = pick(s, allAirports().filter((x) => Math.abs(x.lat) < 35 && category(x) >= 3));
    const hours = randInt(s, 18, 72);
    s.airports[a.id].closedUntil = s.time + hours * HOUR; s.airports[a.id].closedReason = 'Tropical cyclone';
    return ev(s, 'weather_disaster', `Cyclone hits ${a.city}`, `${a.id} closed for about ${hours} hours. Expect cancellations and diversions in the region.`, Math.ceil(hours / 24), { airport: a.id }, { delay: 1 }, 2);
  } },
  { type: 'natural_disaster', weight: 0.4, minGapDays: 200, make: (s) => {
    const a = pick(s, allAirports().filter((x) => category(x) >= 4));
    const hours = randInt(s, 24, 120);
    s.airports[a.id].closedUntil = s.time + hours * HOUR; s.airports[a.id].closedReason = pick(s, ['Volcanic ash', 'Earthquake damage', 'Flooding']);
    return ev(s, 'natural_disaster', `${s.airports[a.id].closedReason} closes ${a.city}`, `${a.name} is closed. Tourism to ${countryName(a.country)} will suffer for weeks.`, randInt(s, 20, 60), { airport: a.id, country: a.country }, { tourism: 0.8 }, 3);
  } },
  { type: 'supply_chain', weight: 0.8, minGapDays: 200, make: (s) => ev(s, 'supply_chain', 'Aerospace supply chain disruption', 'Engine and parts shortages delay new aircraft deliveries and push up lease rates.', randInt(s, 60, 180), { global: true }, { deliveryDelayDays: 30, cost: 1.05 }, 2) },
  { type: 'manufacturer_issue', weight: 0.5, minGapDays: 300, make: (s) => {
    const types = AIRCRAFT_LIST.filter((t) => t.status === 'in_service' && Object.values(s.aircraft).some((a) => a.typeId === t.id));
    if (!types.length) return null;
    const t = pick(s, types);
    const days = randInt(s, 5, 25);
    return ev(s, 'manufacturer_issue', `Regulators ground ${t.manufacturer} ${t.model} fleet`, `A safety directive requires inspections of all ${t.model} aircraft. Operators must keep them on the ground for about ${days} days.`, days, { aircraftType: t.id }, { grounding: true }, 3);
  } },
  { type: 'tourism_boom', weight: 1.4, minGapDays: 60, make: (s) => {
    const c = pick(s, Object.values(COUNTRIES).filter((x) => x.open >= 0.5));
    return ev(s, 'tourism_boom', `Tourism boom in ${c.name}`, `A major event and favourable exchange rates make ${c.name} the destination of the season.`, randInt(s, 60, 180), { country: c.code }, { tourism: 1.3 }, 1);
  } },
  { type: 'tourism_decline', weight: 0.9, minGapDays: 60, make: (s) => {
    const c = pick(s, Object.values(COUNTRIES));
    return ev(s, 'tourism_decline', `Tourism slump in ${c.name}`, `Travel advisories and a strong currency reduce visitor numbers.`, randInt(s, 60, 150), { country: c.code }, { tourism: 0.75 }, 1);
  } },
  { type: 'tech', weight: 0.5, minGapDays: 300, make: (s) => { s.world.techLevel += 0.02; return ev(s, 'tech', 'Breakthrough in air traffic management', 'New procedures shorten routes and reduce delays industry-wide.', 365, { global: true }, { delay: 0.9 }, 1); } },
  { type: 'carbon_reg', weight: 0.5, minGapDays: 500, make: (s) => { s.world.carbonPrice *= 1.3; return ev(s, 'carbon_reg', 'Stricter emissions regulation', 'Governments tighten carbon pricing for aviation. Emissions costs rise by around 30%.', 30, { global: true }, {}, 2); } },
  { type: 'airport_expansion', weight: 0.6, minGapDays: 200, make: (s) => {
    const a = pick(s, allAirports().filter((x) => category(x) >= 5));
    s.airports[a.id].extraRunways += 1;
    return ev(s, 'airport_expansion', `${a.name} opens new runway`, `Slot capacity at ${a.id} increases significantly.`, 7, { airport: a.id }, {}, 1);
  } },
  { type: 'sanctions', weight: 0.2, minGapDays: 1000, make: (s) => {
    const c = pick(s, Object.values(COUNTRIES).filter((x) => x.open < 0.4 && !s.world.sanctions.includes(x.code)));
    if (!c) return null;
    s.world.sanctions.push(c.code);
    return ev(s, 'sanctions', `Aviation sanctions on ${c.name}`, `International carriers may no longer serve ${c.name}. Existing routes are suspended.`, randInt(s, 180, 720), { country: c.code }, { demand: 0.5 }, 3);
  } },
];

function lastOfType(s: GameState, type: string): number {
  for (let i = s.world.eventHistory.length - 1; i >= 0; i--) if (s.world.eventHistory[i].type === type) return s.world.eventHistory[i].t;
  return -Infinity;
}

export function eventsDaily(s: GameState): void {
  // expire events
  for (const e of s.world.events) {
    if (s.time >= e.endAt) {
      if (e.type === 'sanctions' && e.scope.country) s.world.sanctions = s.world.sanctions.filter((c) => c !== e.scope.country);
      addNews(s, 'world', `Ended: ${e.title}`, 'Conditions are returning to normal.', 0);
    }
  }
  s.world.events = s.world.events.filter((e) => s.time < e.endAt);
  // conflicts close all airports in the country
  for (const e of s.world.events) if (e.effects.closure && e.scope.country) {
    for (const a of allAirports()) if (a.country === e.scope.country) { s.airports[a.id].closedUntil = Math.max(s.airports[a.id].closedUntil, s.time + DAY + HOUR); s.airports[a.id].closedReason = 'Airspace closed (conflict)'; }
  }
  // roll new events (~ one meaningful event every ~10 days at frequency 1); 60-day grace period after founding
  if (s.time - (s.airlines[s.playerId]?.foundedAt ?? 0) < 60 * DAY) return;
  if (!chance(s, 0.1 * s.settings.eventFrequency)) return;
  const avail = TEMPLATES.filter((t) => s.time - lastOfType(s, t.type) > t.minGapDays * DAY && !s.world.events.some((e) => e.type === t.type));
  const tpl = weightedPick(s, avail, (t) => t.weight);
  if (!tpl) return;
  const e = tpl.make(s);
  if (!e) return;
  startEvent(s, e);
}
export function startEvent(s: GameState, e: ActiveEvent): void {
  s.world.events.push(e);
  s.world.eventHistory.push({ t: s.time, title: e.title, type: e.type });
  if (s.world.eventHistory.length > 300) s.world.eventHistory.shift();
  const cat = e.type.startsWith('fuel') ? 'fuel' : e.type === 'recession' || e.type === 'boom' ? 'economy' : e.type.includes('airport') || e.type.includes('weather') ? 'airport' : e.type === 'manufacturer_issue' || e.type === 'supply_chain' ? 'aviation' : 'world';
  addNews(s, cat, e.title, e.description, e.severity >= 3 ? 3 : e.severity >= 2 ? 2 : 1);
  createDecisionFor(s, e);
}

/* ------------------------------------------------------------------ decisions */
export function createDecisionFor(s: GameState, e: ActiveEvent): void {
  const al = s.airlines[s.playerId];
  if (!al) return;
  const exposed = playerExposure(s, e);
  if (e.type === 'fuel_crisis') {
    pushDecision(s, { title: 'Fuel crisis: how will you respond?', body: `Fuel prices are surging. Your airline burns roughly ${Math.round(monthlyFuelT(s, al))} tonnes per month.`, kind: 'fuel_crisis', eventId: e.id, options: [
      { id: 'surcharge', label: 'Introduce fuel surcharge', detail: 'Raise all fares by 8%. Protects margins but some passengers will defect; satisfaction -3.' },
      { id: 'absorb', label: 'Absorb the costs', detail: 'Keep fares unchanged. Margins fall; customers appreciate it (+2 satisfaction).' },
      { id: 'cut', label: 'Trim marginal capacity', detail: 'Advisor will flag the weakest routes for review; awareness -2.' },
    ] });
  } else if ((e.type === 'pandemic' || e.type === 'recession') && exposed) {
    pushDecision(s, { title: `${e.title}: response plan`, body: 'Demand is collapsing. How do you want to protect the airline?', kind: 'demand_shock', eventId: e.id, options: [
      { id: 'cost_cut', label: 'Cost-cutting programme', detail: 'Reduce salary levels 10% for 6 months: saves payroll, morale -12.' },
      { id: 'liquidity', label: 'Secure liquidity', detail: 'Draw a 24-month emergency credit line (if lenders agree).' },
      { id: 'hold', label: 'Hold steady', detail: 'Keep the network and staff intact for the recovery.' },
    ] });
  } else if (e.type === 'manufacturer_issue' && exposed) {
    pushDecision(s, { title: 'Fleet grounding', body: `Some of your aircraft are affected by: ${e.title}.`, kind: 'grounding', eventId: e.id, options: [
      { id: 'wetlease', label: 'Wet-lease replacement capacity', detail: 'Pay a partner to fly key flights: costs about $45,000 per grounded aircraft per day for the grounding, reputation protected.' },
      { id: 'cancel', label: 'Cancel affected flights', detail: 'Accept cancellations and compensation; reputation -3.' },
    ] });
  }
}
function pushDecision(s: GameState, d: Omit<Decision, 'id' | 'createdAt' | 'deadline'>): void {
  s.decisions.push({ ...d, id: newId(s, 'dc'), createdAt: s.time, deadline: s.time + 5 * DAY });
}
function playerExposure(s: GameState, e: ActiveEvent): boolean {
  if (e.scope.global) return true;
  if (e.scope.aircraftType) return Object.values(s.aircraft).some((a) => a.ownerId === s.playerId && a.typeId === e.scope.aircraftType);
  return Object.values(s.routes).some((r) => r.airlineId === s.playerId);
}
export function monthlyFuelT(s: GameState, al: Airline): number {
  const days = al.finance.daily.slice(-30);
  const fuel = -days.reduce((a, d) => a + (d.byCat.fuel ?? 0), 0);
  return fuel / Math.max(200, s.world.fuel.price) * (30 / Math.max(1, days.length));
}

export function resolveDecision(s: GameState, id: string, optionId: string): string | null {
  const d = s.decisions.find((x) => x.id === id);
  if (!d || d.resolved) return 'Decision not found.';
  const al = s.airlines[s.playerId];
  d.resolved = optionId;
  switch (`${d.kind}:${optionId}`) {
    case 'fuel_crisis:surcharge': for (const r of Object.values(s.routes)) if (r.airlineId === al.id) { r.priceY *= 1.08; r.priceJ *= 1.08; r.priceF *= 1.08; } al.reputation.satisfaction -= 3; break;
    case 'fuel_crisis:absorb': al.rolling.satisfaction += 2; break;
    case 'fuel_crisis:cut': al.reputation.awareness -= 2; s.advisor.lastRun = 0; break;
    case 'demand_shock:cost_cut':
      for (const g of ['cabin', 'mechanics', 'ground', 'admin'] as const) { al.staff[g].salaryMult *= 0.9; al.staff[g].morale -= 12; }
      for (const p of Object.values(al.staff.pilots)) { p.salaryMult *= 0.9; p.morale -= 12; }
      break;
    case 'demand_shock:liquidity': {
      // handled by finance module through the normal loan path
      const r = takeLoan(s, al, Math.max(5e6, Math.min(200e6, al.cash * 0.5 + 5e6)), 24, 'credit_line', 'Emergency credit line');
      if (typeof r === 'string') { addNews(s, 'player', 'Credit line refused', r, 2, al.id); }
      break;
    }
    case 'grounding:wetlease': {
      const e = s.world.events.find((x) => x.id === d.eventId);
      const n = Object.values(s.aircraft).filter((a) => a.ownerId === al.id && a.typeId === e?.scope.aircraftType).length;
      const days = e ? Math.ceil((e.endAt - s.time) / DAY) : 7;
      post(s, al, 'lease', -n * days * 45000, `Wet-lease replacement capacity (${n} aircraft, ${days} days)`);
      if (e) e.effects.grounding = false; // flights continue with wet-leased capacity
      break;
    }
    case 'grounding:cancel': al.reputation.reliability -= 3; break;
    case 'labor:accept': { const g = d.data?.group as string; const pct = Number(d.data?.raisePct ?? 0) / 100;
      if (g === 'pilots') for (const p of Object.values(al.staff.pilots)) { p.salaryMult *= 1 + pct; p.morale = Math.min(100, p.morale + 15); }
      else { const p = al.staff[g as 'cabin']; p.salaryMult *= 1 + pct; p.morale = Math.min(100, p.morale + 15); }
      void setSalary; break; }
    case 'labor:counter': { const g = d.data?.group as string; const pct = Number(d.data?.raisePct ?? 0) / 200;
      if (chance(s, 0.55)) {
        if (g === 'pilots') for (const p of Object.values(al.staff.pilots)) { p.salaryMult *= 1 + pct; p.morale += 5; }
        else { const p = al.staff[g as 'cabin']; p.salaryMult *= 1 + pct; p.morale += 5; }
        addNews(s, 'player', 'Union accepts counter-offer', `A ${(pct * 100).toFixed(1)}% raise was agreed.`, 1, al.id);
      } else strike(s, al, g);
      break; }
    case 'labor:refuse': { const g = d.data?.group as string; if (chance(s, 0.7)) strike(s, al, g); else addNews(s, 'player', 'Union backs down', 'Staff accepted the status quo, but morale fell.', 1, al.id);
      if (g === 'pilots') for (const p of Object.values(al.staff.pilots)) p.morale -= 10; else al.staff[g as 'cabin'].morale -= 10; break; }
  }
  return null;
}

function strike(s: GameState, al: Airline, group: string): void {
  const days = randInt(s, 2, 5);
  al.staff.strikeUntil = s.time + days * DAY;
  addNews(s, 'emergency', `${group === 'pilots' ? 'Pilots' : 'Staff'} strike at ${al.name}`, `Industrial action will ground operations for ${days} days. Flights will be cancelled.`, 3, al.id);
  al.reputation.reliability = Math.max(0, al.reputation.reliability - 6);
}

export function laborDecision(s: GameState, al: Airline, group: string, raisePct: number): void {
  pushDecision(s, { title: 'Labour negotiations', body: `The ${group} union demands a ${raisePct}% pay rise in the annual negotiations.`, kind: 'labor', data: { group, raisePct }, options: [
    { id: 'accept', label: `Accept ${raisePct}% raise`, detail: 'Higher payroll, morale +15.' },
    { id: 'counter', label: `Counter-offer ${(raisePct / 2).toFixed(1)}%`, detail: '55% chance of agreement, otherwise a strike.' },
    { id: 'refuse', label: 'Refuse', detail: '70% chance of a 2-5 day strike; morale -10.' },
  ] });
}

/** Auto-resolve expired decisions with their last option ("default"). */
export function decisionsDaily(s: GameState): void {
  for (const d of s.decisions) if (!d.resolved && s.time > d.deadline) resolveDecision(s, d.id, d.options[d.options.length - 1].id);
  s.decisions = s.decisions.filter((d) => !d.resolved || s.time - d.createdAt < 30 * DAY);
}
export { acType, fmtM };
