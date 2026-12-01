/** Aircraft performance model: block times, fuel burn, payload-range and runway requirements. */
import { AIRCRAFT_TYPES, type AircraftType } from '../data/aircraft';
import { COUNTRIES } from '../data/countries';
import { ap, codeAllows, derived, isHotHigh } from './world';
import { distanceKm, bearing } from './geo';
import type { Aircraft, CabinConfig, GameState, Airline } from './types';
import { techBonus } from './research';

export function acType(a: Aircraft | string): AircraftType {
  return AIRCRAFT_TYPES[typeof a === 'string' ? a : a.typeId];
}

/** Cabin area units consumed per seat (1 unit = one economy seat at 30" pitch). */
export function seatUnits(c: CabinConfig): number {
  const y = c.y * (c.pitchY / 30);
  const jUnit = c.pitchJ >= 70 ? 3.6 : c.pitchJ >= 55 ? 2.8 : 2.0;
  const fUnit = c.pitchF >= 80 ? 6 : 4.5;
  return y + c.j * jUnit + c.f * fUnit;
}
export function maxUnits(t: AircraftType): number { return t.seatsMax; }
export function totalSeats(c: CabinConfig): number { return c.f + c.j + c.y; }

export function defaultCabin(t: AircraftType, style: 'lowcost' | 'standard' | 'premium' = 'standard'): CabinConfig {
  if (t.seatsMax === 0) return { f: 0, j: 0, y: 0, pitchY: 30, pitchJ: 40, pitchF: 60, catering: 1, ife: 1, wifi: false, quality: 2 };
  if (t.category === 'bizjet') return { f: 0, j: t.seatsTypical, y: 0, pitchY: 30, pitchJ: 38, pitchF: 60, catering: 5, ife: 4, wifi: true, quality: 5 };
  const longHaul = t.rangeKm > 8000 && t.category !== 'narrowbody';
  if (style === 'lowcost') {
    return { f: 0, j: 0, y: Math.min(t.seatsMax, Math.floor(t.seatsMax * 30 / 29)), pitchY: 29, pitchJ: 40, pitchF: 60, catering: 1, ife: 1, wifi: false, quality: 2 };
  }
  const units = t.seatsMax;
  let f = 0, j = 0;
  if (longHaul) { j = Math.round(t.seatsTypical * (style === 'premium' ? 0.14 : 0.1)); if (t.category === 'jumbo' || style === 'premium') f = Math.round(t.seatsTypical * 0.025); }
  else if (t.category === 'narrowbody' || t.category === 'regional') j = Math.round(t.seatsTypical * (style === 'premium' ? 0.12 : 0.07));
  const pitchJ = longHaul ? 78 : 38; const pitchF = longHaul ? 82 : 60;
  const pitchY = style === 'premium' ? 32 : longHaul ? 31 : 30;
  const cfg: CabinConfig = { f, j, y: 0, pitchY, pitchJ, pitchF, catering: longHaul ? 3 : 2, ife: longHaul ? 3 : 1, wifi: longHaul, quality: 3 };
  const used = seatUnits({ ...cfg, y: 0 });
  cfg.y = Math.max(0, Math.floor(((units * 0.97 - used) * 30) / pitchY));
  // keep close to the typical configuration
  const typicalY = Math.max(0, t.seatsTypical - f - j);
  if (cfg.y > typicalY * 1.08) cfg.y = Math.round(typicalY * 1.05);
  return cfg;
}

export function validateCabin(t: AircraftType, c: CabinConfig): string[] {
  const issues: string[] = [];
  if (t.seatsMax === 0 && totalSeats(c) > 0) issues.push('Freighters cannot carry passengers.');
  if (seatUnits(c) > maxUnits(t) + 0.01) issues.push(`Cabin exceeds available floor space (${seatUnits(c).toFixed(0)} / ${maxUnits(t)} units).`);
  if (totalSeats(c) > t.seatsMax) issues.push(`Exceeds certified maximum of ${t.seatsMax} seats (exit limit).`);
  if (c.pitchY < 28 || c.pitchY > 36) issues.push('Economy pitch must be 28-36".');
  if (c.j > 0 && (c.pitchJ < 36 || c.pitchJ > 80)) issues.push('Business pitch must be 36-80".');
  if (c.f > 0 && (c.pitchF < 50 || c.pitchF > 90)) issues.push('First pitch must be 50-90".');
  if ([c.f, c.j, c.y].some((x) => x < 0 || !Number.isInteger(x))) issues.push('Seat counts must be whole positive numbers.');
  return issues;
}

/** Comfort score 0..100 for a cabin class. */
export function comfortScore(c: CabinConfig, cls: 'y' | 'j' | 'f'): number {
  const pitch = cls === 'y' ? (c.pitchY - 28) / 6 : cls === 'j' ? (c.pitchJ - 36) / 44 : (c.pitchF - 50) / 40;
  const base = cls === 'y' ? 35 : cls === 'j' ? 60 : 75;
  return Math.max(0, Math.min(100, base + pitch * 25 + (c.catering - 3) * 4 + (c.ife - 3) * 4 + (c.wifi ? 4 : 0) + (c.quality - 3) * 5));
}

/** Effective range for an aircraft given its cabin (denser cabins = heavier = less range). */
export function effectiveRange(t: AircraftType, c?: CabinConfig, s?: GameState, airlineId?: string): number {
  let r = t.rangeKm;
  if (c && t.seatsMax > 0) {
    const seats = totalSeats(c);
    if (seats > t.seatsTypical) r *= 1 - 0.12 * ((seats - t.seatsTypical) / Math.max(1, t.seatsMax - t.seatsTypical));
    else r *= 1 + 0.04 * Math.min(1, (t.seatsTypical - seats) / Math.max(1, t.seatsTypical));
  }
  if (s && airlineId) r *= 1 + techBonus(s, airlineId, 'range');
  return r;
}

export function supersonicSpeed(t: AircraftType, from: string, to: string): number {
  const A = ap(from), B = ap(to);
  const sameRegion = COUNTRIES[A.country]?.region === COUNTRIES[B.country]?.region;
  const overwater = sameRegion ? 0.25 : 0.75;
  return t.cruiseKmh * overwater + 950 * (1 - overwater);
}

/** Wind component along track in km/h (positive = tailwind). Simple jet-stream model. */
export function windComponent(from: string, to: string): number {
  const A = ap(from), B = ap(to);
  const brg = bearing(A.lat, A.lon, B.lat, B.lon);
  const midLat = (A.lat + B.lat) / 2;
  const jet = 90 * Math.exp(-(((Math.abs(midLat) - 40) / 15) ** 2)); // westerlies strongest ~40 deg
  return jet * Math.sin((brg * Math.PI) / 180) * 0.6; // eastbound component (sin of bearing: 90deg = east)
}

export interface LegPerf { distanceKm: number; airMin: number; blockMin: number; taxiOut: number; taxiIn: number; fuelKg: number; wind: number; }

export function legPerformance(s: GameState | null, typeOrAc: AircraftType | Aircraft, from: string, to: string, loadFrac = 0.8, airlineId?: string): LegPerf {
  const t = 'typeId' in typeOrAc ? acType(typeOrAc) : typeOrAc;
  const A = ap(from), B = ap(to);
  const d = distanceKm(A.lat, A.lon, B.lat, B.lon) * 1.04; // routing inefficiency
  const wind = windComponent(from, to);
  let speed = t.category === 'supersonic' ? supersonicSpeed(t, from, to) : t.cruiseKmh * (t.engineType === 'turboprop' ? 0.92 : d < 600 ? 0.84 : d < 1500 ? 0.9 : 0.94);
  speed = Math.max(200, speed + wind);
  const airMin = (d / speed) * 60 + (t.engineType === 'turboprop' ? 10 : 16);
  const ca = derived(s, from).cat, cb = derived(s, to).cat;
  const taxiOut = 6 + ca * 1.1; const taxiIn = 4 + cb * 0.6;
  const blockMin = Math.round(airMin + taxiOut + taxiIn);
  let ageF = 1, condF = 1, tech = 0;
  if ('typeId' in typeOrAc && s) {
    const ageY = (s.time - typeOrAc.builtAt) / (365.25 * 86400000);
    ageF = 1 + Math.max(0, ageY) * 0.003;
    condF = 1 + (100 - typeOrAc.condition) * 0.0008;
  }
  if (s && airlineId) tech = techBonus(s, airlineId, 'fuel');
  const burn = t.fuelBurnKgH * (0.86 + 0.14 * Math.min(1, Math.max(0, loadFrac)));
  const fuelKg = burn * (airMin / 60) * ageF * condF * (1 - tech) + t.fuelBurnKgH * 0.22 * ((taxiOut + taxiIn) / 60);
  return { distanceKm: d / 1.04, airMin, blockMin, taxiOut, taxiIn, fuelKg, wind };
}

export function requiredTakeoffM(s: GameState | null, t: AircraftType, from: string, distKm: number): number {
  const frac = Math.min(1, distKm / t.rangeKm);
  let req = t.takeoffM * (0.68 + 0.32 * frac);
  if (isHotHigh(ap(from))) req *= 1.25;
  return Math.round(req);
}

export interface Feasibility { ok: boolean; issues: string[]; warnings: string[] }

/** Can aircraft type (optionally with a specific cabin) operate from -> to? */
export function legFeasibility(s: GameState, t: AircraftType, from: string, to: string, cabin?: CabinConfig, airline?: Airline): Feasibility {
  const issues: string[] = []; const warnings: string[] = [];
  if (from === to) issues.push('Origin and destination are the same airport.');
  const A = ap(from), B = ap(to);
  if (!A || !B) return { ok: false, issues: ['Unknown airport.'], warnings };
  const dist = distanceKm(A.lat, A.lon, B.lat, B.lon);
  const range = effectiveRange(t, cabin, s, airline?.id);
  if (dist > range) issues.push(`Distance ${Math.round(dist)} km exceeds ${t.model} range of ${Math.round(range)} km with this cabin.`);
  else if (dist > range * 0.92) warnings.push('Route is near the aircraft\'s maximum range: payload restrictions likely on headwind days.');
  if (dist < 80) issues.push('Distance below 80 km is not commercially viable.');
  for (const id of [from, to]) {
    const dv = derived(s, id);
    const need = id === from ? requiredTakeoffM(s, t, id, dist) : t.landingM;
    const needTo = requiredTakeoffM(s, t, id, dist);
    const req = Math.max(need, needTo);
    if (dv.longestRunwayM < req) issues.push(`${id}: runway ${dv.longestRunwayM} m is shorter than the ${req} m required by the ${t.model}.`);
    if (!codeAllows(dv.maxCode, t.code)) issues.push(`${id}: airport cannot handle code ${t.code} aircraft (max code ${dv.maxCode}).`);
    if (t.code === 'F' && dv.runways[0].widthM < 45) issues.push(`${id}: runway too narrow for ${t.model}.`);
    if (t.category === 'supersonic' && dv.curfew) warnings.push(`${id}: noise restrictions apply to supersonic operations.`);
  }
  if (airline && t.certifiedIn && !airline.aocs.some((c) => t.certifiedIn!.includes(c))) {
    issues.push(`${t.model} is only certified for operators in: ${t.certifiedIn.join(', ')}.`);
  }
  return { ok: issues.length === 0, issues, warnings };
}

export function minTurnaround(s: GameState, t: AircraftType, airlineId: string): number {
  const base = { turboprop: 25, regional: 30, narrowbody: 40, widebody: 80, jumbo: 100, freighter: 70, bizjet: 30, supersonic: 75 }[t.category];
  return Math.round(base * (1 - techBonus(s, airlineId, 'turnaround')));
}

export function distanceBetween(a: string, b: string): number {
  const A = ap(a), B = ap(b);
  return distanceKm(A.lat, A.lon, B.lat, B.lon);
}
