/** New game creation: settings, presets, player airline and the initial world. */
import { AIRCRAFT_TYPES } from '../data/aircraft';
import { ALLIANCE_TEMPLATES } from '../data/names';
import type { AiPersonality } from '../data/names';
import type { Airline, GameState, Settings, Difficulty, Reputation } from './types';
import { allAirports, ensureRegistry, makeAirportDyn, rebuildRegistry, ap } from './world';
import { initWorld } from './economy';
import { makeExecutive, makeStaff, pilotPool } from './crew';
import { DAY } from './time';
import { makeAircraft, newPrice, refreshUsedMarket, leaseQuote } from './market';
import { post, takeLoan } from './finance';
import { addNews } from './news';
import { pickAiTemplates, spawnAiAirline } from './ai';
import { updateWeather } from './weather';
import { computeMarkets } from './demand';
import { generateFlights } from './flights';
import { generateContracts } from './contracts';
import { newId } from './rng';
import { acType, defaultCabin } from './perf';

export const SAVE_VERSION = 3;

export const DEFAULT_SETTINGS: Settings = {
  difficulty: 'normal', economyDifficulty: 1, fuelPriceMult: 1, demandMult: 1, regulationIntensity: 1, failureRateMult: 1, eventFrequency: 1,
  aiCount: 6, aiDifficulty: 1, realTime: false, offlineProgress: true, offlineMaxHours: 48, offlineRate: 1, autosaveMinutes: 2,
  autoFerry: true, autoMaintenance: true, autoHR: true, earlyAirportOwnership: false, sandboxEnabled: false, sandboxLogging: true, showLocalTimes: true,
  advisor: { name: 'Ava', formality: 0.6, conciseness: 0.4, tone: 'neutral', detail: 'standard' },
};

export const DIFFICULTY_PRESETS: Record<Difficulty, Partial<Settings>> = {
  easy: { economyDifficulty: 0.7, demandMult: 1.2, failureRateMult: 0.5, aiDifficulty: 0.7, eventFrequency: 0.6, regulationIntensity: 0.6 },
  normal: { economyDifficulty: 1, demandMult: 1, failureRateMult: 1, aiDifficulty: 1, eventFrequency: 1, regulationIntensity: 1 },
  hard: { economyDifficulty: 1.25, demandMult: 0.9, failureRateMult: 1.4, aiDifficulty: 1.25, eventFrequency: 1.3, regulationIntensity: 1.3 },
  brutal: { economyDifficulty: 1.5, demandMult: 0.8, failureRateMult: 1.8, aiDifficulty: 1.5, eventFrequency: 1.6, regulationIntensity: 1.6 },
};

export interface StartAircraft { typeId: string; count: number; ownership: 'leased' | 'owned' }
export interface NewGameSetup {
  airlineName: string; iata: string; icao: string; slogan: string;
  colors: { primary: string; secondary: string; accent: string };
  logo: Airline['logo'];
  homeCountry: string; startAirport: string;
  cash: number; debt: number; reputation: number;
  aircraft: StartAircraft[];
  staffing: 'auto' | 'lean' | 'generous';
  startDate: string; scenario: string; seed?: number;
  settings: Settings;
}

export const PRESETS: { id: string; name: string; description: string; cash: number; debt: number; reputation: number; aircraft: StartAircraft[] }[] = [
  { id: 'startup', name: 'Small startup airline', description: 'A fresh airline with two leased turboprops and modest capital. The classic rags-to-riches start.', cash: 30e6, debt: 0, reputation: 42, aircraft: [{ typeId: 'AT76', count: 2, ownership: 'leased' }] },
  { id: 'regional', name: 'Regional airline', description: 'An established regional operator with a mixed regional fleet.', cash: 70e6, debt: 20e6, reputation: 50, aircraft: [{ typeId: 'E295', count: 3, ownership: 'leased' }, { typeId: 'AT76', count: 2, ownership: 'owned' }] },
  { id: 'medium', name: 'Medium-sized carrier', description: 'A narrowbody operator ready to build a real network.', cash: 220e6, debt: 120e6, reputation: 55, aircraft: [{ typeId: 'A20N', count: 6, ownership: 'leased' }, { typeId: 'A21N', count: 2, ownership: 'owned' }] },
  { id: 'large', name: 'Large airline', description: 'A national carrier with long-haul aircraft and heavy obligations.', cash: 900e6, debt: 700e6, reputation: 62, aircraft: [{ typeId: 'A20N', count: 12, ownership: 'leased' }, { typeId: 'B789', count: 4, ownership: 'owned' }, { typeId: 'A359', count: 2, ownership: 'leased' }] },
];

function baseRep(r: number): Reputation {
  return { safety: Math.min(95, r + 30), service: r, reliability: r + 15, punctuality: 78, satisfaction: r + 5, awareness: Math.max(5, r - 25), loyalty: Math.max(5, r - 20), overall: r };
}

export function createAirline(s: GameState, o: { name: string; iata: string; icao: string; homeCountry: string; hub: string; colors: Airline['colors']; slogan: string; isPlayer: boolean; cash: number; personality?: AiPersonality; logo?: Airline['logo']; reputation?: number }): Airline {
  const id = o.isPlayer ? 'player' : newId(s, 'al');
  const repBase = o.reputation ?? (o.personality === 'premium' ? 64 : o.personality === 'lowcost' ? 52 : 58);
  const al: Airline = {
    id, isPlayer: o.isPlayer, name: o.name, iata: o.iata.toUpperCase().slice(0, 2), icao: o.icao.toUpperCase().slice(0, 3), slogan: o.slogan,
    colors: o.colors, logo: o.logo ?? { shape: 'circle', text: o.iata.toUpperCase().slice(0, 2), icon: 'plane' }, uniformStyle: 'classic', brandStyle: 'modern',
    homeCountry: o.homeCountry, aocs: [o.homeCountry], hubs: [o.hub], cash: o.cash,
    reputation: baseRep(repBase), staff: undefined as unknown as Airline['staff'], loans: [], hedges: [],
    finance: { ledger: [], daily: [], today: {}, monthAcc: {}, months: [], taxableYTD: 0, creditRating: 'BBB', negativeDays: 0, bankruptcyWarning: false, investors: { shares: 100e6, valuation: 0, dividendsPaid: 0, ownershipPct: 100 } },
    campaigns: [], loyalty: { enabled: o.personality === 'premium' || o.personality === 'national', name: `${o.name.split(' ')[0]} Miles`, members: 0, tierBenefits: 1, costPerPax: 0.8 },
    allianceId: null, codeshares: [], trafficRights: {}, personality: o.personality, bankrupt: false, foundedAt: s.time,
    serviceLevel: { ancillaryFees: 1, baggageFee: o.personality === 'lowcost', seatFee: o.personality === 'lowcost' },
    marketingBudget: o.isPlayer ? 2000 : 8000,
    stats: { paxTotal: 0, flightsTotal: 0, onTime: 0, delayed: 0, cancelled: 0, cargoTotalT: 0, revenueTotal: 0 },
    rolling: { onTimeRate: 0.8, lf: 0.75, complaints: 0, satisfaction: repBase + 5, techIncidents: 0 },
    coverage: {}, partnerPax: 0,
  };
  al.staff = makeStaff(s, al);
  s.airlines[id] = al;
  return al;
}

export function emptyState(seed: number, settings: Settings, startTime: number): GameState {
  return {
    version: SAVE_VERSION,
    meta: { id: `g${seed.toString(36)}${Date.now().toString(36)}`, saveName: 'New airline', createdAt: Date.now(), seed, lastRealTime: Date.now(), playTimeSec: 0, scenario: 'custom' },
    settings, time: startTime, speed: 1, paused: true, rng: seed | 0, nextId: 1, playerId: 'player',
    airports: {}, customAirports: [], airlines: {}, aircraft: {}, routes: {}, flights: {}, flightLog: [],
    market: { used: [], orders: [], priceIndex: {}, backlog: {}, leaseRateIndex: 1 },
    marketCache: {}, demandStats: {}, world: undefined as unknown as GameState['world'], decisions: [], news: [], contracts: [],
    alliances: [], research: { completed: {}, active: [] }, achievements: [], challenges: [],
    advisor: { recs: [], log: [], lastRun: 0 }, sandboxLog: [], constructions: [],
    counters: { lastDay: Math.floor(startTime / DAY), lastHour: Math.floor(startTime / 3600000), lastWeek: Math.floor(startTime / (7 * DAY)), lastMonth: new Date(startTime).getUTCMonth() },
    progression: { tier: 1, score: 0, milestones: {} }, ui: { lastReport: null }, gameOver: null,
  };
}

export function createGame(setup: NewGameSetup): GameState {
  const seed = setup.seed ?? Math.floor(Math.random() * 2 ** 31);
  const start = Date.parse(setup.startDate + 'T00:00:00Z') || Date.UTC(2027, 0, 1);
  const s = emptyState(seed, { ...setup.settings }, start);
  s.meta.saveName = setup.airlineName;
  s.meta.scenario = setup.scenario;
  rebuildRegistry([]);
  ensureRegistry(s);
  for (const a of allAirports()) s.airports[a.id] = makeAirportDyn(a.id);
  initWorld(s);
  updateWeather(s);
  for (const t of Object.values(AIRCRAFT_TYPES)) s.market.priceIndex[t.id] = 1;
  // player
  const home = setup.homeCountry || ap(setup.startAirport).country;
  const player = createAirline(s, {
    name: setup.airlineName, iata: setup.iata, icao: setup.icao, homeCountry: home, hub: setup.startAirport, colors: setup.colors,
    slogan: setup.slogan, isPlayer: true, cash: setup.cash, logo: setup.logo, reputation: setup.reputation,
  });
  player.loyalty.enabled = false;
  player.staff.execs.push(makeExecutive(s, 'CEO', 55), makeExecutive(s, 'COO', 45));
  if (setup.debt > 0) {
    player.loans.push({ id: newId(s, 'ln'), principal: setup.debt, balance: setup.debt, ratePct: 6.5, termMonths: 120, monthsLeft: 120, monthlyPayment: setup.debt * (0.065 / 12) / (1 - Math.pow(1 + 0.065 / 12, -120)), takenAt: start, kind: 'term', label: 'Founding debt' });
  }
  for (const sa of setup.aircraft) {
    const t = AIRCRAFT_TYPES[sa.typeId];
    if (!t) continue;
    for (let i = 0; i < sa.count; i++) {
      const owned = sa.ownership === 'owned';
      const ageY = t.status === 'discontinued' ? 8 : 1 + (i % 3);
      const price = newPrice(s, t) * Math.exp(-0.065 * ageY);
      const ac = makeAircraft(s, player, t, { builtAt: start - ageY * 365.25 * DAY, location: setup.startAirport, ownership: owned ? 'owned' : 'leased', price: owned ? price : 0, cabin: defaultCabin(t) });
      ac.hoursSinceA = 100 * i; ac.hoursSinceB = 600 * i; ac.lastC = start - (200 + 90 * i) * DAY; ac.lastD = start - (800 + 200 * i) * DAY;
      if (!owned) { const q = leaseQuote(s, t, 72, ageY); ac.lease = { monthly: q.monthly, startAt: start, endAt: start + 72 * 30.44 * DAY, minCondition: 60, deposit: q.deposit }; }
    }
  }
  startingStaff(s, player, setup.staffing);
  // alliances
  s.alliances = ALLIANCE_TEMPLATES.map((a) => ({ id: a.id, name: a.name, color: a.color, members: [], minReputation: a.minReputation, minFleet: a.minFleet, annualFeeM: a.annualFeeM, reputation: 60 }));
  // AI
  const templates = pickAiTemplates(s, setup.settings.aiCount, setup.startAirport);
  for (const tpl of templates) spawnAiAirline(s, tpl);
  const ais = Object.values(s.airlines).filter((a) => !a.isPlayer);
  ais.forEach((a, i) => { if (a.personality !== 'lowcost' && a.personality !== 'cargo' && i < 9) { const al = s.alliances[i % 3]; al.members.push(a.id); a.allianceId = al.id; } });
  refreshUsedMarket(s, 30);
  generateContracts(s, 6);
  computeMarkets(s);
  generateFlights(s);
  addNews(s, 'player', `${player.name} is ready for take-off`, `Welcome, CEO. Your airline is based at ${ap(setup.startAirport).name}. Open the Route Planner to create your first route, then assign an aircraft in the Timetable.`, 2, player.id);
  return s;
}

export function startingStaff(s: GameState, al: Airline, mode: 'auto' | 'lean' | 'generous'): void {
  const f = mode === 'lean' ? 0.85 : mode === 'generous' ? 1.25 : 1.05;
  let mech = 0, cabin = 0, n = 0;
  for (const ac of Object.values(s.aircraft)) {
    if (ac.ownerId !== al.id) continue;
    n++;
    const t = acType(ac);
    pilotPool(al, t.family).count += Math.ceil(13 * f);
    cabin += Math.ceil(Math.ceil((ac.cabin.y + ac.cabin.j + ac.cabin.f) / t.cabinCrewPer) * 6.5 * f);
    mech += { turboprop: 3, regional: 4, narrowbody: 6, widebody: 10, jumbo: 14, freighter: 8, bizjet: 2, supersonic: 12 }[t.category];
  }
  al.staff.cabin.count = cabin; al.staff.mechanics.count = Math.ceil(mech * 0.8 * f);
  al.staff.ground.count = Math.ceil((8 + n * 5) * f); al.staff.admin.count = Math.ceil((4 + n * 2.5) * f);
  al.staff.research.count = 0;
  void post; void takeLoan;
}
