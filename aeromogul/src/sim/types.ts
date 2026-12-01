import type { AiPersonality } from '../data/names';
import type { RegionId } from '../data/countries';

export type ID = string;

/* ------------------------------------------------------------------ settings */
export type Difficulty = 'easy' | 'normal' | 'hard' | 'brutal';
export interface Settings {
  difficulty: Difficulty;
  economyDifficulty: number;      // 0.5 (generous) .. 1.5 (harsh)
  fuelPriceMult: number;          // initial multiplier on fuel price
  demandMult: number;             // passenger demand multiplier
  regulationIntensity: number;    // 0 (lax) .. 2 (strict)
  failureRateMult: number;        // technical failure frequency multiplier
  eventFrequency: number;         // world event frequency multiplier
  aiCount: number;
  aiDifficulty: number;           // 0.5 .. 1.5
  realTime: boolean;              // 1 game second per real second when true
  offlineProgress: boolean;
  offlineMaxHours: number;        // cap of simulated game hours when returning
  offlineRate: number;            // game seconds per real second while away (1 = real time)
  autosaveMinutes: number;        // real minutes between autosaves
  autoFerry: boolean;             // automatically reposition out-of-position aircraft
  autoMaintenance: boolean;       // automatically schedule heavy checks when due
  autoHR: boolean;                // automatically hire to meet crew requirements
  earlyAirportOwnership: boolean; // scenario option: allow airport purchase from day one
  sandboxEnabled: boolean;        // sandbox editor unlocked
  sandboxLogging: boolean;
  showLocalTimes: boolean;
  advisor: AdvisorPersonality;
}
export interface AdvisorPersonality {
  name: string;
  formality: number;    // 0 casual .. 1 formal
  conciseness: number;  // 0 verbose .. 1 terse
  tone: 'neutral' | 'optimistic' | 'cautious' | 'blunt';
  detail: 'summary' | 'standard' | 'full';
}

/* ------------------------------------------------------------------ airports */
export interface AirportStatic {
  id: string; icao: string; name: string; city: string; country: string;
  lat: number; lon: number; utc: number; paxM: number; runwayM: number; cargoKt: number;
  flags: string; custom?: boolean; dataQuality: 'approximate' | 'estimated' | 'custom';
}
export type WeatherCond = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog' | 'wind';
export interface Weather { cond: WeatherCond; severity: number; windKts: number; windDir: number; tempC: number; }
export interface Runway { id: string; lengthM: number; widthM: number; surface: string; heading: number; }
export interface ConstructionProject {
  id: ID; kind: InfraKind; airportId: string; startedAt: number; completesAt: number; cost: number; label: string; ownerId: ID;
  newAirport?: AirportStatic;
}
export type InfraKind = 'runway_extend' | 'runway_new' | 'terminal' | 'cargo_terminal' | 'hangar' | 'lounge' | 'ground' | 'maintenance_base' | 'new_airport';
/** Mutable per-airport state saved with the game. Static data lives in the airport registry. */
export interface AirportDyn {
  id: string;
  weather: Weather;
  closedUntil: number;
  closedReason?: string;
  demandMod: number;            // temporary event modifier
  ownerId?: ID;
  extraRunwayM: number;         // runway extension from construction
  extraRunways: number;
  terminalLevel: number;        // 0..5 additional terminal expansions
  cargoLevel: number;
  hangarLevel: number;          // own hangar / MRO capacity
  loungeLevel: number;
  groundLevel: number;
  feeMult: number;              // owner-set fee multiplier
  ownerDiscount: number;        // discount for owner's own flights 0..0.5
  strikeUntil: number;
  /** Airline hangars leased at this airport: airlineId -> level */
  bases: Record<ID, number>;
  purchasePrice?: number;
  stats: { movementsToday: number; paxToday: number; revenueMonth: number; costMonth: number };
}

/* ------------------------------------------------------------------ aircraft */
export interface CabinConfig {
  f: number; j: number; y: number;
  pitchY: number;       // inches 28..34
  pitchJ: number;       // 38..80 (80 = lie flat)
  pitchF: number;
  catering: number;     // 1..5
  ife: number;          // 1..5 in-flight entertainment
  wifi: boolean;
  quality: number;      // interior quality 1..5
}
export interface Livery { primary: string; secondary: string; accent: string; tail: 'solid' | 'stripe' | 'swoosh' | 'split'; titles: boolean; }
export interface ScheduleLeg {
  id: ID;
  routeId: ID | null;
  from: string; to: string;
  /** Departure minute of the week in UTC: day*1440 + minute (0..10079). */
  depWeekMin: number;
  flightNo: string;
  kind: 'pax' | 'cargo';
}
export interface MaintRecord { date: number; type: CheckType | 'repair' | 'inspection'; cost: number; airport: string; note: string; }
export type CheckType = 'A' | 'B' | 'C' | 'D';
export type AircraftStatusT = 'active' | 'maintenance' | 'aog' | 'delivery' | 'stored';
export interface Aircraft {
  id: ID; typeId: string; ownerId: ID;
  registration: string; name: string;
  builtAt: number; acquiredAt: number;
  ownership: 'owned' | 'leased' | 'financed';
  lease?: { monthly: number; startAt: number; endAt: number; minCondition: number; deposit: number };
  loanId?: ID;
  purchasePrice: number;
  bookValue: number;
  cabin: CabinConfig;
  livery: Livery;
  location: string | null;
  status: AircraftStatusT;
  currentFlightId: ID | null;
  flightHours: number; cycles: number;
  condition: number;           // 0..100
  hoursSinceA: number; hoursSinceB: number;
  lastC: number; lastD: number; // timestamps
  maintenance: { type: CheckType | 'repair'; until: number; airport: string; cost: number } | null;
  /** Earliest time the aircraft can depart again (after turnaround / repair). */
  readyAt: number;
  lastArrival: number;
  deliveryAt?: number;
  deliveryAirport?: string;
  schedule: ScheduleLeg[];
  genUntil: number;            // flights generated up to (timestamp)
  history: MaintRecord[];
  stats30: { revenue: number; cost: number; flights: number; hours: number; delays: number };
  totals: { revenue: number; cost: number; flights: number };
  forSale?: number;            // asking price if listed
  subFleetTag?: string;
}

/* ------------------------------------------------------------------ routes */
export interface RouteDay { d: number; pax: number; cap: number; rev: number; cost: number; flights: number; cargoKg: number; }
export interface Route {
  id: ID; airlineId: ID; a: string; b: string; distanceKm: number;
  kind: 'pax' | 'cargo';
  priceY: number; priceJ: number; priceF: number; priceCargo: number;  // multipliers of reference fare
  pricingMode: 'manual' | 'auto' | 'competitor';
  openedAt: number;
  history: RouteDay[];        // last 90 days
  totals: { pax: number; rev: number; cost: number; flights: number };
  marketingBoost: number;
  aoc: string;                // country of the operating certificate used
  flightBase: number;         // base flight number (outbound = base, return = base+1)
  suspended?: boolean;
}

/* ------------------------------------------------------------------ flights */
export type FlightStatus =
  | 'scheduled' | 'boarding' | 'ready' | 'departing' | 'taxiing' | 'airborne' | 'cruising' | 'descending'
  | 'approaching' | 'landed' | 'arriving' | 'completed' | 'delayed' | 'cancelled' | 'diverted' | 'emergency';
export interface Flight {
  id: ID; airlineId: ID; aircraftId: ID; routeId: ID | null; legKey: string; flightNo: string;
  kind: 'pax' | 'cargo' | 'ferry' | 'charter';
  from: string; to: string; plannedTo: string;
  schedDep: number; schedArr: number;
  estDep: number; estArr: number;
  actDep: number; actArr: number;   // 0 when not happened
  offBlock: number; takeoff: number; landing: number;
  status: FlightStatus;
  delayMin: number; delayReason: string;
  pax: { y: number; j: number; f: number }; connPax: number;
  cargoKg: number; fuelKg: number;
  revenue: number; cost: number;
  distanceKm: number; blockMin: number;
  crew: { pilots: number; cabin: number };
  contractId?: ID;
  weatherNote?: string;
  diverted?: string;
  emergency?: string;
  costBreakdown?: Record<string, number>;
}
export interface FlightLogEntry {
  id: ID; airlineId: ID; flightNo: string; from: string; to: string; aircraftId: ID; dep: number; arr: number;
  status: 'completed' | 'cancelled' | 'diverted'; delayMin: number; delayReason: string;
  pax: number; seats: number; cargoKg: number; revenue: number; cost: number; kind: Flight['kind'];
}

/* ------------------------------------------------------------------ staff */
export type StaffGroup = 'pilots' | 'cabin' | 'mechanics' | 'ground' | 'admin' | 'airport' | 'research';
export interface StaffPool {
  count: number; salaryMult: number; morale: number; fatigue: number; experience: number;
  hiring: { count: number; arrivesAt: number }[];
}
export interface PilotPool extends StaffPool { family: string; training: { count: number; from: string; until: number }[] }
export interface Executive {
  id: ID; role: ExecRole; name: string; skill: number; salary: number; hiredAt: number; morale: number; level: number;
}
export type ExecRole = 'CEO' | 'COO' | 'CFO' | 'CCO' | 'CPO' | 'CTO';
export interface Staff {
  pilots: Record<string, PilotPool>;
  cabin: StaffPool; mechanics: StaffPool; ground: StaffPool; admin: StaffPool; airport: StaffPool; research: StaffPool;
  execs: Executive[];
  nextNegotiation: number;
  unionDemand?: { group: StaffGroup; raisePct: number; deadline: number };
  strikeUntil: number;
}

/* ------------------------------------------------------------------ finance */
export type TxnCategory =
  | 'ticket' | 'cargo' | 'charter' | 'ancillary' | 'loyalty' | 'codeshare' | 'airport_income' | 'contract' | 'aircraft_sale'
  | 'loan_in' | 'investment' | 'hedge_gain' | 'insurance_payout' | 'sandbox' | 'other_income'
  | 'fuel' | 'salaries' | 'maintenance' | 'lease' | 'aircraft_purchase' | 'deposit' | 'airport_fees' | 'landing_fees'
  | 'parking' | 'navigation' | 'catering' | 'handling' | 'insurance' | 'marketing' | 'training' | 'infrastructure'
  | 'admin' | 'tax' | 'interest' | 'loan_repay' | 'compensation' | 'refunds' | 'hedge_loss' | 'research' | 'emissions'
  | 'recruitment' | 'distribution' | 'permits' | 'alliance' | 'penalty' | 'other_expense' | 'depreciation' | 'dividend';
export const INCOME_CATS: TxnCategory[] = ['ticket', 'cargo', 'charter', 'ancillary', 'loyalty', 'codeshare', 'airport_income', 'contract', 'hedge_gain', 'insurance_payout', 'other_income'];
export const NON_OPERATING: TxnCategory[] = ['dividend', 'aircraft_purchase', 'deposit', 'loan_in', 'loan_repay', 'aircraft_sale', 'investment', 'sandbox', 'infrastructure'];
export interface Txn { t: number; cat: TxnCategory; amount: number; memo: string; ref?: string }
export interface Loan {
  id: ID; principal: number; balance: number; ratePct: number; termMonths: number; monthsLeft: number;
  monthlyPayment: number; takenAt: number; kind: 'term' | 'aircraft' | 'bond' | 'overdraft' | 'credit_line'; label: string;
}
export interface Hedge { id: ID; pct: number; price: number; startAt: number; endAt: number; premium: number; }
export interface DaySnapshot {
  d: number;                                    // day timestamp (UTC midnight)
  cash: number; revenue: number; expenses: number; profit: number;
  pax: number; seats: number; flights: number; cancelled: number; delayed: number; cargoT: number;
  fleet: number; routes: number; reputation: number; fuelPrice: number; debt: number;
  byCat: Partial<Record<TxnCategory, number>>;
}
export interface FinanceState {
  ledger: Txn[];                 // recent transactions (capped)
  daily: DaySnapshot[];          // full history of daily snapshots (capped at ~5 years)
  today: Partial<Record<TxnCategory, number>>;
  monthAcc: Partial<Record<TxnCategory, number>>;
  months: { m: number; byCat: Partial<Record<TxnCategory, number>> }[];
  taxableYTD: number;
  creditRating: CreditRating;
  negativeDays: number;
  bankruptcyWarning: boolean;
  investors: { shares: number; valuation: number; dividendsPaid: number; ownershipPct: number };
}
export type CreditRating = 'AAA' | 'AA' | 'A' | 'BBB' | 'BB' | 'B' | 'CCC' | 'D';

/* ------------------------------------------------------------------ reputation & marketing */
export interface Reputation {
  safety: number; service: number; reliability: number; punctuality: number;
  satisfaction: number; awareness: number; loyalty: number; overall: number;
}
export interface Campaign {
  id: ID; kind: 'global' | 'regional' | 'route' | 'loyalty_promo' | 'sale'; target: string; budgetPerDay: number;
  startAt: number; endAt: number; label: string; effect: number;
}
export interface LoyaltyProgram { enabled: boolean; name: string; members: number; tierBenefits: number; costPerPax: number; }

/* ------------------------------------------------------------------ airline */
export interface Airline {
  id: ID; isPlayer: boolean; name: string; iata: string; icao: string; slogan: string;
  colors: { primary: string; secondary: string; accent: string };
  logo: { shape: 'circle' | 'square' | 'shield' | 'wing' | 'diamond'; text: string; icon: 'plane' | 'star' | 'globe' | 'bird' | 'none' };
  uniformStyle: string; brandStyle: string;
  homeCountry: string; aocs: string[];      // countries where the group holds air operator certificates
  hubs: string[];
  cash: number;
  reputation: Reputation;
  staff: Staff;
  loans: Loan[];
  hedges: Hedge[];
  finance: FinanceState;
  campaigns: Campaign[];
  loyalty: LoyaltyProgram;
  allianceId: ID | null;
  codeshares: ID[];
  trafficRights: Record<string, { status: 'granted' | 'pending' | 'denied'; until: number; cost: number }>;
  personality?: AiPersonality;
  aiState?: { lastReview: number; targetFleet: number; mood: number; failedRoutes: string[] };
  bankrupt: boolean; foundedAt: number;
  serviceLevel: { ancillaryFees: number; baggageFee: boolean; seatFee: boolean };
  marketingBudget: number;  // baseline daily brand spend
  stats: { paxTotal: number; flightsTotal: number; onTime: number; delayed: number; cancelled: number; cargoTotalT: number; revenueTotal: number };
  rolling: { onTimeRate: number; lf: number; complaints: number; satisfaction: number; techIncidents: number };
  /** Crew coverage ratios (available / required) by pilot family and 'cabin','mechanics','ground'. */
  coverage: Record<string, number>;
  partnerPax: number;
}

/* ------------------------------------------------------------------ world */
export interface ActiveEvent {
  id: ID; type: string; title: string; description: string; startAt: number; endAt: number;
  scope: { region?: RegionId; country?: string; airport?: string; airline?: ID; aircraftType?: string; global?: boolean };
  effects: Partial<{ demand: number; fuel: number; cost: number; closure: boolean; economy: number; delay: number; tourism: number; deliveryDelayDays: number; grounding: boolean; cargo: number }>;
  severity: number;
}
export interface Decision {
  id: ID; eventId?: ID; title: string; body: string; createdAt: number; deadline: number;
  options: { id: string; label: string; detail: string }[]; kind: string; data?: Record<string, unknown>; resolved?: string;
}
export interface NewsItem {
  id: ID; t: number; cat: NewsCategory; title: string; body: string; priority: 0 | 1 | 2 | 3; read: boolean; airlineId?: ID; link?: string;
}
export type NewsCategory = 'aviation' | 'economy' | 'competitors' | 'airline' | 'airport' | 'market' | 'fuel' | 'world' | 'player' | 'achievement' | 'emergency';

export interface UsedListing {
  id: ID; typeId: string; builtAt: number; flightHours: number; cycles: number; condition: number; price: number;
  seller: string; location: string; listedAt: number; expiresAt: number; inspected: boolean; hiddenIssues: number; leaseAvailable: boolean;
}
export interface Order {
  id: ID; airlineId: ID; typeId: string; count: number; deliveredCount: number; unitPrice: number; deposit: number;
  orderedAt: number; nextDeliveryAt: number; intervalDays: number; cabin: CabinConfig; financing: 'cash' | 'loan';
  deliveryAirport: string;
}
export interface MarketState {
  used: UsedListing[]; orders: Order[];
  priceIndex: Record<string, number>;     // type -> multiplier
  backlog: Record<string, number>;        // type -> months of backlog
  leaseRateIndex: number;
}
export interface Contract {
  id: ID; kind: 'cargo' | 'charter' | 'vip' | 'government' | 'sports' | 'humanitarian';
  title: string; from: string; to: string;
  // charter: one-off flight with min seats on a date; cargo: weekly tonnage over weeks
  seats: number; cargoT: number; weeks: number; date: number; deadline: number;
  payment: number; penalty: number; status: 'offered' | 'accepted' | 'completed' | 'failed' | 'expired';
  airlineId?: ID; assignedAircraft?: ID; progressT: number; client: string; expiresAt: number; minRangeKm: number;
}
export interface Alliance {
  id: ID; name: string; color: string; members: ID[]; founderId?: ID; minReputation: number; minFleet: number; annualFeeM: number; reputation: number;
}
export interface ResearchState {
  completed: Record<string, number>;   // tech id -> completion time
  active: { id: string; progress: number; startedAt: number; fundingPerDay: number }[];
}
export interface Achievement { id: string; unlockedAt: number }
export interface Challenge {
  id: ID; title: string; description: string; metric: string; target: number; startValue: number; startAt: number; endAt: number;
  reward: { cash?: number; reputation?: number }; status: 'active' | 'completed' | 'failed' | 'offered'; kind: 'timed' | 'scenario' | 'crisis';
}
export interface AdvisorRec {
  id: ID; dept: AdvisorDept; title: string; recommendation: string; reasoning: string[]; data: { label: string; value: string }[];
  benefit: string; cost: string; risks: string[]; confidence: number; horizon: string; assumptions: string[]; preview: string;
  action?: AdvisorAction; createdAt: number; status: 'open' | 'approved' | 'rejected' | 'ignored' | 'failed'; priority: number; key: string;
  result?: string; followUpAt?: number; baseline?: number;
}
export type AdvisorDept = 'routes' | 'finance' | 'fleet' | 'scheduling' | 'marketing' | 'staffing' | 'maintenance' | 'operations' | 'airports' | 'research';
export type AdvisorAction =
  | { type: 'open_route'; from: string; to: string; aircraftId?: string; typeId?: string; acquire?: 'lease' | 'buy'; roundTrips: number }
  | { type: 'set_price'; routeId: ID; y: number; j: number; f: number }
  | { type: 'close_route'; routeId: ID }
  | { type: 'lease_aircraft'; typeId: string; base: string }
  | { type: 'sell_aircraft'; aircraftId: ID }
  | { type: 'schedule_check'; aircraftId: ID; check: CheckType }
  | { type: 'hire'; group: StaffGroup | string; count: number }
  | { type: 'campaign'; kind: Campaign['kind']; target: string; budgetPerDay: number; days: number }
  | { type: 'take_loan'; amount: number; months: number }
  | { type: 'repay_loan'; loanId: ID; amount: number }
  | { type: 'research'; techId: string }
  | { type: 'pricing_mode'; routeId: ID; mode: Route['pricingMode'] }
  | { type: 'add_hub'; airport: string }
  | { type: 'hedge'; pct: number; months: number }
  | { type: 'raise_salaries'; group: StaffGroup; pct: number };

export interface MarketCacheEntry { y: number; j: number; f: number; conn: number; cargoKg: number; flightsPerDay: number; spill: number; share: number; priceY: number; }
export interface WorldState {
  economy: { global: number; regions: Record<string, number>; inflation: number; interestBase: number; trend: number };
  fuel: { price: number; base: number; trend: number; regional: Record<string, number>; history: { d: number; p: number }[]; shock: number };
  events: ActiveEvent[];
  eventHistory: { t: number; title: string; type: string }[];
  sanctions: string[];           // country codes under aviation sanctions (game events)
  carbonPrice: number;           // USD per tonne CO2 (regional regulation intensity applies)
  techLevel: number;
  restrictedPairs: string[];     // "CC-CC" country pairs with suspended traffic rights
}

export interface GameState {
  version: number;
  meta: { id: ID; saveName: string; createdAt: number; seed: number; lastRealTime: number; playTimeSec: number; scenario: string };
  settings: Settings;
  time: number;            // game time in ms (UTC)
  speed: number;           // speed index into SPEEDS
  paused: boolean;
  rng: number;             // PRNG state
  nextId: number;
  playerId: ID;
  airports: Record<string, AirportDyn>;
  customAirports: AirportStatic[];
  airlines: Record<ID, Airline>;
  aircraft: Record<ID, Aircraft>;
  routes: Record<ID, Route>;
  flights: Record<ID, Flight>;
  flightLog: FlightLogEntry[];
  market: MarketState;
  marketCache: Record<string, MarketCacheEntry>;   // key `${airlineId}|${from}|${to}`
  demandStats: Record<string, { demand: number; served: number; d: number }>;  // `${from}|${to}` directed, last computed
  world: WorldState;
  decisions: Decision[];
  news: NewsItem[];
  contracts: Contract[];
  alliances: Alliance[];
  research: ResearchState;
  achievements: Achievement[];
  challenges: Challenge[];
  advisor: { recs: AdvisorRec[]; log: AdvisorRec[]; lastRun: number };
  sandboxLog: { t: number; real: number; action: string }[];
  constructions: ConstructionProject[];
  counters: { lastDay: number; lastHour: number; lastWeek: number; lastMonth: number };
  progression: { tier: number; score: number; milestones: Record<string, number> };
  ui: { lastReport?: CatchUpReport | null };
  gameOver?: { at: number; reason: string } | null;
}

export interface CatchUpReport {
  realElapsedSec: number; gameElapsedMin: number; capped: boolean;
  flightsCompleted: number; flightsDelayed: number; flightsCancelled: number; flightsOperated: number;
  revenue: number; expenses: number; net: number;
  maintenanceDue: string[]; events: string[]; opportunities: string[]; warnings: string[];
  startTime: number; endTime: number;
}
