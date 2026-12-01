/** Regulation: traffic rights (freedoms of the air), cabotage, permits, sanctions, emissions and noise rules. */
import { COUNTRIES, countryName } from '../data/countries';
import type { Airline, GameState } from './types';
import { ap } from './world';
import { chance } from './rng';
import { DAY } from './time';
import { post, fmtM } from './finance';
import { addNews } from './news';

export interface RightsCheck {
  status: 'ok' | 'needs_permit' | 'pending' | 'denied' | 'prohibited';
  aoc: string | null; reason: string; permitKey?: string; permitCost?: number; permitDays?: number; approvalChance?: number;
}

function sameBloc(a: string, b: string): boolean {
  return !!COUNTRIES[a]?.bloc && COUNTRIES[a]?.bloc === COUNTRIES[b]?.bloc;
}
export function permitKey(aoc: string, foreign: string): string { return [aoc, foreign].sort().join('-') + `@${aoc}`; }

/** Determine whether an airline may operate between two airports and under which AOC. */
export function checkRights(s: GameState, al: Airline, from: string, to: string): RightsCheck {
  const ca = ap(from).country, cb = ap(to).country;
  const pair = [ca, cb].sort().join('-');
  if (s.world.restrictedPairs.includes(pair)) return { status: 'prohibited', aoc: null, reason: `Traffic between ${countryName(ca)} and ${countryName(cb)} is currently suspended.` };
  for (const c of [ca, cb]) {
    if (s.world.sanctions.includes(c) && !al.aocs.includes(c)) return { status: 'prohibited', aoc: null, reason: `${countryName(c)} is under aviation sanctions.` };
  }
  if (ca === cb) {
    if (al.aocs.includes(ca)) return { status: 'ok', aoc: ca, reason: 'Domestic route.' };
    const blocAoc = al.aocs.find((c) => sameBloc(c, ca));
    if (blocAoc) return { status: 'ok', aoc: blocAoc, reason: 'Single aviation market (bloc cabotage allowed).' };
    return { status: 'prohibited', aoc: null, reason: `Cabotage: only ${countryName(ca)} carriers may fly domestic routes there. Establish a subsidiary (AOC) in ${countryName(ca)}.` };
  }
  // international
  let aoc = al.aocs.find((c) => c === ca || c === cb) ?? null;
  if (!aoc) {
    const blocAoc = al.aocs.find((c) => sameBloc(c, ca) && sameBloc(c, cb));
    if (blocAoc) return { status: 'ok', aoc: blocAoc, reason: 'Intra-bloc route under single aviation market.' };
    return { status: 'prohibited', aoc: null, reason: `Fifth-freedom route: neither ${countryName(ca)} nor ${countryName(cb)} is home to one of your operating certificates.` };
  }
  const foreign = aoc === ca ? cb : ca;
  if (sameBloc(aoc, foreign)) return { status: 'ok', aoc, reason: 'Intra-bloc international route (no permit needed).' };
  const openA = COUNTRIES[aoc]?.open ?? 0.5, openB = COUNTRIES[foreign]?.open ?? 0.5;
  if (Math.min(openA, openB) >= 0.75 && s.settings.regulationIntensity < 1.5) return { status: 'ok', aoc, reason: 'Open-skies agreement in place.' };
  const key = permitKey(aoc, foreign);
  const tr = al.trafficRights[key];
  if (tr?.status === 'granted') return { status: 'ok', aoc, reason: `Traffic rights granted (${countryName(aoc)}-${countryName(foreign)}).`, permitKey: key };
  if (tr?.status === 'pending') return { status: 'pending', aoc, reason: `Permit application pending, decision by ${new Date(tr.until).toISOString().slice(0, 10)}.`, permitKey: key };
  const reg = s.settings.regulationIntensity;
  const permitCost = Math.round((40000 + 200000 * (1 - Math.min(openA, openB))) * (0.5 + reg * 0.5));
  const permitDays = Math.round(7 + 30 * (1 - Math.min(openA, openB)) * (0.5 + reg * 0.5));
  const approvalChance = Math.max(0.05, Math.min(0.97, Math.min(openA, openB) * 1.1 + (al.reputation.overall - 50) / 200 - reg * 0.08));
  if (tr?.status === 'denied' && s.time < tr.until) return { status: 'denied', aoc, reason: `Permit denied. You may re-apply after ${new Date(tr.until).toISOString().slice(0, 10)}.`, permitKey: key };
  return { status: 'needs_permit', aoc, reason: `Bilateral traffic rights required between ${countryName(aoc)} and ${countryName(foreign)}.`, permitKey: key, permitCost, permitDays, approvalChance };
}

export function applyForPermit(s: GameState, al: Airline, from: string, to: string): string | null {
  const r = checkRights(s, al, from, to);
  if (r.status !== 'needs_permit' || !r.permitKey) return r.status === 'ok' ? 'No permit needed.' : r.reason;
  if (al.cash < (r.permitCost ?? 0)) return 'Insufficient cash for the permit application fee.';
  post(s, al, 'permits', -(r.permitCost ?? 0), `Traffic rights application ${r.permitKey}`);
  al.trafficRights[r.permitKey] = { status: 'pending', until: s.time + (r.permitDays ?? 14) * DAY, cost: r.permitCost ?? 0 };
  (al.trafficRights[r.permitKey] as { chance?: number }).chance = r.approvalChance;
  return null;
}

/** Daily processing of pending permits. */
export function processPermits(s: GameState): void {
  for (const al of Object.values(s.airlines)) {
    for (const [k, tr] of Object.entries(al.trafficRights)) {
      if (tr.status !== 'pending' || s.time < tr.until) continue;
      const p = (tr as { chance?: number }).chance ?? 0.6;
      if (chance(s, p)) {
        al.trafficRights[k] = { status: 'granted', until: 0, cost: tr.cost };
        if (al.isPlayer) addNews(s, 'player', 'Traffic rights granted', `Your application (${k.split('@')[0]}) was approved. You can now open routes between these countries.`, 2, al.id);
      } else {
        al.trafficRights[k] = { status: 'denied', until: s.time + 60 * DAY, cost: tr.cost };
        if (al.isPlayer) addNews(s, 'player', 'Traffic rights denied', `Authorities rejected your application (${k.split('@')[0]}). You may re-apply in 60 days.`, 2, al.id);
      }
    }
  }
}

/** Cost to establish a subsidiary / AOC in a new country. */
export function aocCost(s: GameState, country: string): number {
  const c = COUNTRIES[country];
  return Math.round((3e6 + (c?.wealth ?? 0.6) * 6e6) * (0.6 + s.settings.regulationIntensity * 0.4));
}
export function establishAOC(s: GameState, al: Airline, country: string): string | null {
  if (!COUNTRIES[country]) return 'Unknown country.';
  if (al.aocs.includes(country)) return 'Already holds an AOC there.';
  if (s.world.sanctions.includes(country)) return 'Country is under sanctions.';
  if (al.isPlayer && s.progression.tier < 3 && !s.settings.sandboxEnabled) return 'Subsidiaries unlock at progression tier 3 (National carrier).';
  const cost = aocCost(s, country);
  if (al.cash < cost) return `Requires ${fmtM(cost)}.`;
  post(s, al, 'permits', -cost, `Subsidiary & air operator certificate in ${countryName(country)}`);
  al.aocs.push(country);
  addNews(s, 'player', `Subsidiary established in ${countryName(country)}`, `${al.name} now holds an operating certificate in ${countryName(country)}, enabling domestic and international routes from there.`, 2, al.id);
  return null;
}

/** Emissions cost per tonne of fuel burnt for a departure country. */
export function carbonCostPerFuelT(s: GameState, country: string, airlineId: string, emissionsReduction: number): number {
  const c = COUNTRIES[country];
  const regional = c?.bloc === 'EU' || country === 'GB' || country === 'CH' ? 1 : c && c.wealth > 1 ? 0.35 : 0.1;
  const co2PerFuelT = 3.16;
  return s.world.carbonPrice * regional * co2PerFuelT * 0.7 * s.settings.regulationIntensity * (1 - emissionsReduction);
}
