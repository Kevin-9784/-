/**
 * Airport registry: static reference data merged with derived (estimated) gameplay values.
 * Derived values (fees, slots, curfews, runway details beyond the longest runway, terminal capacity)
 * are generated deterministically from category and are clearly labelled as estimates in the UI.
 */
import { AIRPORTS_RAW } from '../data/airportsRaw';
import { COUNTRIES, regionOf } from '../data/countries';
import { hash01 } from './rng';
import { distanceKm } from './geo';
import type { AirportDyn, AirportStatic, GameState, Runway } from './types';

export const CATEGORY_LABEL = ['', 'Small airfield', 'Small regional', 'Regional', 'Medium', 'Large', 'Major international', 'Mega hub'];

function parseRaw(): AirportStatic[] {
  const out: AirportStatic[] = [];
  for (const line of AIRPORTS_RAW.split('\n')) {
    const p = line.split('|');
    if (p.length < 11) continue;
    out.push({
      id: p[0], icao: p[1], name: p[2], city: p[3], country: p[4], lat: +p[5], lon: +p[6], utc: +p[7],
      paxM: +p[8], runwayM: +p[9], cargoKt: p[10] ? +p[10] : Math.round(+p[8] * 8), flags: p[11] || '',
      dataQuality: 'approximate',
    });
  }
  return out;
}

export const BASE_AIRPORTS: AirportStatic[] = parseRaw();
let registry: Record<string, AirportStatic> = {};
let list: AirportStatic[] = [];
let registryKey = '';
const derivedCache = new Map<string, unknown>();

export function rebuildRegistry(custom: AirportStatic[]): void {
  registry = {};
  for (const a of BASE_AIRPORTS) registry[a.id] = a;
  for (const a of custom) registry[a.id] = a;
  list = Object.values(registry);
  registryKey = custom.map((c) => c.id).join(',');
  derivedCache.clear();
}
rebuildRegistry([]);
export function ensureRegistry(s: GameState): void {
  const key = s.customAirports.map((c) => c.id).join(',');
  if (key !== registryKey) rebuildRegistry(s.customAirports);
}
export function ap(id: string): AirportStatic { return registry[id]; }
export function allAirports(): AirportStatic[] { return list; }
export function hasAirport(id: string): boolean { return !!registry[id]; }

export function category(a: AirportStatic): number {
  const p = a.paxM;
  if (p >= 55) return 7; if (p >= 25) return 6; if (p >= 10) return 5; if (p >= 4) return 4; if (p >= 1.5) return 3; if (p >= 0.4) return 2; return 1;
}
export function isCargoHub(a: AirportStatic): boolean { return a.flags.includes('C') || a.cargoKt >= 1000; }
export function isHotHigh(a: AirportStatic): boolean { return a.flags.includes('H'); }
export function hasCurfewFlag(a: AirportStatic): boolean { return a.flags.includes('Q'); }

const CODE_ORDER = ['A', 'B', 'C', 'D', 'E', 'F'];
export interface AirportDerived {
  cat: number; catLabel: string; runways: Runway[]; longestRunwayM: number; maxCode: string;
  slotsPerHour: number; background: number; curfew: [number, number] | null; // local minutes [start,end)
  landingFeePerT: number; paxFee: number; parkingPerHour: number; navFactor: number;
  terminalCapM: number; cargoLevel: number; mroLevel: number; region: string; wealth: number;
  popularity: number; tourism: number; infrastructure: number; restrictions: string[];
  slotCoordinated: boolean;
}

export function derived(s: GameState | null, id: string): AirportDerived {
  const dyn = s?.airports[id];
  const key = dyn ? `${id}|${dyn.extraRunwayM}|${dyn.extraRunways}|${dyn.terminalLevel}|${dyn.cargoLevel}|${dyn.hangarLevel}|${dyn.groundLevel}|${dyn.feeMult}` : id;
  const hit = derivedCache.get(key) as AirportDerived | undefined;
  if (hit) return hit;
  const a = registry[id];
  const cat = category(a);
  const country = COUNTRIES[a.country];
  const wealth = country?.wealth ?? 0.6;
  const h = hash01(a.id);
  const nRunways = (cat >= 7 ? 4 : cat >= 6 ? 3 : cat >= 5 ? 2 : cat >= 4 && h > 0.5 ? 2 : 1) + (dyn?.extraRunways ?? 0);
  const baseHeading = Math.round(hash01(a.id + 'h') * 18) * 10;
  const runways: Runway[] = [];
  for (let i = 0; i < nRunways; i++) {
    const len = i === 0 ? a.runwayM + (dyn?.extraRunwayM ?? 0) : Math.round((a.runwayM * (0.72 + 0.2 * hash01(a.id + i))) / 10) * 10;
    const hd = (baseHeading + (i % 2 === 1 && h > 0.6 ? 60 : 0)) % 180;
    const n1 = Math.round(hd / 10) || 18;
    runways.push({
      id: `${String(n1).padStart(2, '0')}/${String(n1 + 18 > 36 ? n1 - 18 : n1 + 18).padStart(2, '0')}${nRunways > 1 ? ['L', 'R', 'C', 'W', 'E', 'N'][i] : ''}`,
      lengthM: len, widthM: cat >= 6 && i === 0 ? 60 : len > 2400 ? 45 : 30,
      surface: len < 1200 && cat <= 1 ? 'asphalt/gravel' : hash01(a.id + 's' + i) > 0.5 ? 'concrete' : 'asphalt', heading: hd,
    });
  }
  let codeIdx = cat >= 6 ? 5 : cat >= 3 ? 4 : cat >= 2 ? 3 : 2;
  if (dyn && dyn.groundLevel >= 2) codeIdx = Math.min(5, codeIdx + 1);
  const slotsPerHour = [0, 10, 16, 24, 34, 50, 70, 90][cat] + (dyn?.extraRunways ?? 0) * 28;
  const background = [0, 0.1, 0.15, 0.25, 0.4, 0.55, 0.7, 0.8][cat] + (hasCurfewFlag(a) && cat >= 6 ? 0.1 : 0);
  let curfew: [number, number] | null = null;
  if (hasCurfewFlag(a)) curfew = [23 * 60, 6 * 60];
  else if (cat <= 2) curfew = [22 * 60, 6 * 60];
  else if (cat === 3) curfew = [0, 5 * 60];
  const feeMult = dyn?.feeMult ?? 1;
  const termLv = dyn?.terminalLevel ?? 0;
  const r: AirportDerived = {
    cat, catLabel: isCargoHub(a) && cat <= 4 ? 'Cargo airport' : CATEGORY_LABEL[cat], runways,
    longestRunwayM: Math.max(...runways.map((x) => x.lengthM)), maxCode: CODE_ORDER[codeIdx],
    slotsPerHour, background: Math.min(0.92, background), curfew,
    landingFeePerT: (4 + 6 * wealth) * (0.6 + cat * 0.12) * feeMult,
    paxFee: (2 + 12 * wealth) * (0.5 + cat * 0.08) * feeMult,
    parkingPerHour: (2 + 3 * wealth) * (0.6 + cat * 0.1),
    navFactor: 0.6 + wealth * 0.4,
    terminalCapM: (a.paxM * 1.15 + 0.4) * (1 + 0.25 * termLv),
    cargoLevel: Math.min(5, Math.floor(Math.log10(a.cargoKt + 1) * 1.4) + (dyn?.cargoLevel ?? 0)),
    mroLevel: (cat >= 5 ? 2 : cat >= 3 ? 1 : 0) + (dyn?.hangarLevel ?? 0),
    region: regionOf(a.country), wealth,
    popularity: Math.min(100, Math.round(20 + Math.log10(a.paxM * 1e6 + 1) * 9 + h * 10)),
    tourism: tourismIndex(a),
    infrastructure: Math.min(5, Math.round(cat * 0.7 + termLv * 0.4 + (dyn?.groundLevel ?? 0) * 0.4)),
    restrictions: [
      ...(curfew ? [`Night operations restricted ${fmtMin(curfew[0])}-${fmtMin(curfew[1])} local`] : []),
      ...(isHotHigh(a) ? ['High elevation / hot climate: reduced takeoff performance (+25% runway required)'] : []),
      ...(hasCurfewFlag(a) ? ['Noise-sensitive: Chapter 3/4 aircraft pay noise surcharge'] : []),
    ],
    slotCoordinated: cat >= 5 || hasCurfewFlag(a),
  };
  derivedCache.set(key, r);
  return r;
}
function fmtMin(m: number) { return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }

const TOURIST_CITIES = new Set(['Orlando', 'Las Vegas', 'Cancun', 'Palma', 'Malaga', 'Alicante', 'Antalya', 'Ibiza', 'Phuket', 'Denpasar', 'Maui', 'Kona', 'Honolulu', 'Punta Cana', 'Heraklion', 'Rhodes', 'Santorini', 'Mykonos', 'Male', 'Mauritius', 'Mahe', 'Nice', 'Faro', 'Funchal', 'Las Palmas', 'Tenerife', 'Arrecife', 'Hurghada', 'Sharm el-Sheikh', 'Marrakesh', 'Venice', 'Dubrovnik', 'Split', 'Cusco', 'Queenstown', 'Cairns', 'Sanya', 'Koh Samui', 'Krabi', 'Phu Quoc', 'Nha Trang', 'Boracay', 'Siem Reap', 'Nadi', 'Papeete', 'Aspen', 'Vail', 'Jackson', 'Montego Bay', 'Nassau', 'Oranjestad', 'Bridgetown', 'Zanzibar', 'Victoria Falls', 'Bariloche', 'Ushuaia', 'Galapagos', 'Easter Island', 'Uluru', 'Corfu', 'Kos', 'Chania', 'Dalaman', 'Bodrum', 'Langkawi', 'Puerto Vallarta', 'San Jose del Cabo', 'Varadero', 'Goa', 'Okinawa', 'Ishigaki', 'Jeju', 'Cartagena', 'Liberia', 'Djerba', 'Enfidha', 'Agadir', 'Olbia', 'Menorca', 'Mahon', 'Paphos', 'Larnaca', 'Malta', 'Fort Myers', 'Tampa', 'Miami', 'Paris', 'Rome', 'London', 'Barcelona', 'Istanbul', 'Bangkok', 'Dubai', 'Singapore', 'New York', 'Tokyo', 'Kilimanjaro', 'Longyearbyen', 'Rovaniemi', 'Tromso', 'Reykjavik', 'Lihue']);
function tourismIndex(a: AirportStatic): number {
  return TOURIST_CITIES.has(a.city) ? 0.75 + hash01(a.city) * 0.25 : 0.2 + hash01(a.id + 't') * 0.3;
}

export function makeAirportDyn(id: string): AirportDyn {
  return {
    id, weather: { cond: 'clear', severity: 0, windKts: 8, windDir: 270, tempC: 15 }, closedUntil: 0, demandMod: 1,
    extraRunwayM: 0, extraRunways: 0, terminalLevel: 0, cargoLevel: 0, hangarLevel: 0, loungeLevel: 0, groundLevel: 0,
    feeMult: 1, ownerDiscount: 0, strikeUntil: 0, bases: {}, stats: { movementsToday: 0, paxToday: 0, revenueMonth: 0, costMonth: 0 },
  };
}

export function airportDist(a: string, b: string): number {
  const A = registry[a], B = registry[b];
  return distanceKm(A.lat, A.lon, B.lat, B.lon);
}

/** Return the local minute-of-day at an airport for a UTC timestamp. */
export function localMinute(id: string, t: number): number {
  const off = (registry[id]?.utc ?? 0) * 60;
  const m = Math.floor(t / 60000) + off;
  return ((m % 1440) + 1440) % 1440;
}
export function inCurfew(s: GameState | null, id: string, t: number): boolean {
  const c = derived(s, id).curfew;
  if (!c) return false;
  const m = localMinute(id, t);
  return c[0] > c[1] ? m >= c[0] || m < c[1] : m >= c[0] && m < c[1];
}
export function codeAllows(maxCode: string, code: string): boolean { return CODE_ORDER.indexOf(code) <= CODE_ORDER.indexOf(maxCode); }

/** Search airports by IATA, ICAO, city, name or country name. */
export function searchAirports(q: string, limit = 30): AirportStatic[] {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  const res: { a: AirportStatic; score: number }[] = [];
  for (const a of list) {
    let score = 0;
    if (a.id.toLowerCase() === t) score = 100;
    else if (a.icao.toLowerCase() === t) score = 95;
    else if (a.id.toLowerCase().startsWith(t)) score = 60;
    else if (a.city.toLowerCase().startsWith(t)) score = 50;
    else if (a.name.toLowerCase().includes(t)) score = 30;
    else if (a.city.toLowerCase().includes(t)) score = 25;
    else if ((COUNTRIES[a.country]?.name ?? '').toLowerCase().startsWith(t)) score = 20;
    else if (a.country.toLowerCase() === t) score = 20;
    if (score) res.push({ a, score: score + Math.log10(a.paxM + 1) });
  }
  return res.sort((x, y) => y.score - x.score).slice(0, limit).map((x) => x.a);
}

/** Parse imported airports from CSV text (same column order as the built-in data) or JSON array. */
export function parseAirportImport(text: string): { airports: AirportStatic[]; errors: string[] } {
  const errors: string[] = []; const airports: AirportStatic[] = [];
  const trimmed = text.trim();
  let rows: Record<string, unknown>[] = [];
  if (trimmed.startsWith('[')) {
    try { rows = JSON.parse(trimmed); } catch (e) { return { airports, errors: ['Invalid JSON: ' + (e as Error).message] }; }
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
    for (const line of lines) {
      const p = line.split(/[|,;\t]/).map((x) => x.trim());
      rows.push({ id: p[0], icao: p[1], name: p[2], city: p[3], country: p[4], lat: p[5], lon: p[6], utc: p[7], paxM: p[8], runwayM: p[9], cargoKt: p[10], flags: p[11] });
    }
  }
  rows.forEach((r, i) => {
    const id = String(r.id ?? '').toUpperCase();
    const lat = Number(r.lat), lon = Number(r.lon);
    if (!/^[A-Z0-9]{3}$/.test(id)) { errors.push(`Row ${i + 1}: IATA code must be 3 letters/digits`); return; }
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { errors.push(`Row ${i + 1}: invalid coordinates`); return; }
    const country = String(r.country ?? '').toUpperCase();
    if (!COUNTRIES[country]) { errors.push(`Row ${i + 1}: unknown country code ${country}`); return; }
    airports.push({
      id, icao: String(r.icao ?? '').toUpperCase() || 'ZZZZ', name: String(r.name ?? id), city: String(r.city ?? id), country,
      lat, lon, utc: Number(r.utc) || Math.round(lon / 15), paxM: Math.max(0.01, Number(r.paxM) || 0.2),
      runwayM: Math.max(400, Number(r.runwayM) || 2000), cargoKt: Number(r.cargoKt) || 0, flags: String(r.flags ?? ''),
      custom: true, dataQuality: 'custom',
    });
  });
  return { airports, errors };
}
