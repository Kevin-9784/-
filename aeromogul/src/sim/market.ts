/** Aircraft market: valuations, new orders, leasing, used marketplace, sales, deliveries. */
import { AIRCRAFT_LIST, AIRCRAFT_TYPES, type AircraftType } from '../data/aircraft';
import { REG_PREFIX } from '../data/names';
import type { Aircraft, Airline, CabinConfig, GameState, Order, UsedListing } from './types';
import { chance, newId, pick, rand, randInt, randRange, weightedPick } from './rng';
import { DAY, yearOf } from './time';
import { acType, defaultCabin, validateCabin } from './perf';
import { post, fmtM, takeLoan } from './finance';
import { allAirports, category, hasAirport } from './world';
import { addNews } from './news';
import { hasUnlock } from './research';

const YEAR = 365.25 * DAY;

export function ageYears(s: GameState, ac: Aircraft): number { return Math.max(0, (s.time - ac.builtAt) / YEAR); }

export function newPrice(s: GameState, t: AircraftType): number {
  return t.priceM * 1e6 * (s.market.priceIndex[t.id] ?? 1);
}
export function aircraftMarketValue(s: GameState, ac: Aircraft): number {
  const t = acType(ac);
  const age = ageYears(s, ac);
  const base = t.priceM * 1e6 * (s.market.priceIndex[t.id] ?? 1);
  const disc = t.status === 'discontinued' ? 0.88 : 1;
  const v = base * Math.exp(-0.065 * age) * (0.55 + 0.45 * ac.condition / 100) * disc;
  return Math.max(scrapValue(t), v);
}
export function scrapValue(t: AircraftType): number { return Math.max(t.priceM * 1e6 * 0.03, t.oewT * 3500); }

export function canOrderNew(s: GameState, t: AircraftType, al: Airline): string | null {
  const y = yearOf(s.time);
  if (t.status === 'discontinued' || (t.productionEnd && t.productionEnd < y)) return 'Production has ended - available on the used market only.';
  if (t.status === 'concept') return 'Concept aircraft cannot be ordered.';
  if (t.requiresTech && !hasUnlock(s, al.id, t.requiresTech)) return `Requires research unlock: ${t.requiresTech.replace('_', ' ')}.`;
  if (t.certifiedIn && !al.aocs.some((c) => t.certifiedIn!.includes(c))) return `Only certified for operators in ${t.certifiedIn.join(', ')}.`;
  return null;
}

export function registration(s: GameState, country: string): string {
  const p = REG_PREFIX[country] ?? 'N';
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  if (p === 'N') return `N${randInt(s, 100, 999)}${L[randInt(s, 0, L.length - 1)]}${L[randInt(s, 0, L.length - 1)]}`;
  if (p === 'JA') return `JA${randInt(s, 100, 999)}${L[randInt(s, 0, L.length - 1)]}`;
  if (p === 'HL') return `HL${randInt(s, 7000, 8999)}`;
  if (p === 'B-') return `B-${randInt(s, 1000, 9999)}`;
  let r = p;
  const n = p.endsWith('-') ? 3 : 3;
  for (let i = 0; i < n; i++) r += L[Math.floor(rand(s) * L.length)];
  return r;
}

export function makeAircraft(s: GameState, al: Airline, t: AircraftType, opts: {
  builtAt?: number; location: string; ownership: Aircraft['ownership']; price: number; cabin?: CabinConfig; condition?: number;
  flightHours?: number; cycles?: number; status?: Aircraft['status']; deliveryAt?: number;
}): Aircraft {
  const builtAt = opts.builtAt ?? s.time;
  const age = Math.max(0, (s.time - builtAt) / YEAR);
  const style = al.personality === 'lowcost' ? 'lowcost' : al.personality === 'premium' ? 'premium' : 'standard';
  const ac: Aircraft = {
    id: newId(s, 'ac'), typeId: t.id, ownerId: al.id, registration: registration(s, al.homeCountry),
    name: '', builtAt, acquiredAt: s.time, ownership: opts.ownership, purchasePrice: opts.price,
    bookValue: opts.ownership === 'leased' ? 0 : opts.price,
    cabin: opts.cabin ?? defaultCabin(t, style),
    livery: { primary: al.colors.primary, secondary: al.colors.secondary, accent: al.colors.accent, tail: 'swoosh', titles: true },
    location: opts.status === 'delivery' ? null : opts.location, status: opts.status ?? 'active', currentFlightId: null,
    flightHours: opts.flightHours ?? Math.round(age * 3000), cycles: opts.cycles ?? Math.round(age * 1500),
    condition: opts.condition ?? Math.max(35, 100 - age * 2.2), hoursSinceA: 0, hoursSinceB: 0,
    lastC: s.time - Math.min(age, 1.5) * YEAR * 0.5, lastD: s.time - Math.min(age, 5) * YEAR * 0.5,
    maintenance: null, readyAt: s.time, lastArrival: s.time, schedule: [], genUntil: s.time, history: [],
    stats30: { revenue: 0, cost: 0, flights: 0, hours: 0, delays: 0 }, totals: { revenue: 0, cost: 0, flights: 0 },
    deliveryAt: opts.deliveryAt, deliveryAirport: opts.location,
  };
  s.aircraft[ac.id] = ac;
  return ac;
}

/* ------------------------------------------------------------------ new orders */
export function orderQuote(s: GameState, al: Airline, t: AircraftType, count: number) {
  const unit = newPrice(s, t) * (count >= 10 ? 0.92 : count >= 5 ? 0.95 : 1) * (1 - 0.01 * Math.min(5, s.progression.tier - 1) * (al.isPlayer ? 1 : 0));
  const backlog = s.market.backlog[t.id] ?? 0;
  const entry = Date.UTC(t.entryYear, 0, 1);
  const first = Math.max(s.time + (t.deliveryMonths + backlog) * 30 * DAY, entry);
  return { unit, total: unit * count, deposit: unit * count * 0.1, firstDelivery: first, intervalDays: Math.max(10, 45 - count * 2) };
}
export function placeOrder(s: GameState, al: Airline, typeId: string, count: number, cabin: CabinConfig | undefined, financing: 'cash' | 'loan', deliveryAirport: string): Order | string {
  const t = AIRCRAFT_TYPES[typeId];
  if (!t) return 'Unknown aircraft type.';
  const why = canOrderNew(s, t, al); if (why) return why;
  if (count < 1 || count > 50) return 'Order between 1 and 50 aircraft.';
  if (!hasAirport(deliveryAirport)) return 'Invalid delivery airport.';
  const c = cabin ?? defaultCabin(t);
  const ci = validateCabin(t, c); if (ci.length) return ci[0];
  const q = orderQuote(s, al, t, count);
  if (al.cash < q.deposit) return `Deposit of ${fmtM(q.deposit)} required (10%).`;
  if (financing === 'cash' && al.cash < q.deposit + q.unit * 0.9) return `Insufficient cash for deposit and first delivery payment (${fmtM(q.deposit + q.unit * 0.9)}). Consider loan financing.`;
  post(s, al, 'deposit', -q.deposit, `Order deposit: ${count}x ${t.model}`);
  const o: Order = {
    id: newId(s, 'or'), airlineId: al.id, typeId, count, deliveredCount: 0, unitPrice: q.unit, deposit: q.deposit,
    orderedAt: s.time, nextDeliveryAt: q.firstDelivery, intervalDays: q.intervalDays, cabin: c, financing, deliveryAirport,
  };
  s.market.orders.push(o);
  s.market.backlog[typeId] = (s.market.backlog[typeId] ?? 0) + count * 0.08;
  if (al.isPlayer) addNews(s, 'market', `Order placed: ${count}x ${t.manufacturer} ${t.model}`, `First delivery expected ${new Date(q.firstDelivery).toISOString().slice(0, 10)}. Total value ${fmtM(q.total)}.`, 1, al.id);
  return o;
}
export function cancelOrder(s: GameState, orderId: string): string | null {
  const o = s.market.orders.find((x) => x.id === orderId);
  if (!o) return 'Order not found.';
  const al = s.airlines[o.airlineId];
  const remaining = o.count - o.deliveredCount;
  const depositShare = (o.deposit * remaining) / o.count;
  post(s, al, 'penalty', 0, 'Order cancelled - deposit forfeited');
  s.market.orders = s.market.orders.filter((x) => x !== o);
  addNews(s, 'market', `Order cancelled`, `${remaining}x ${AIRCRAFT_TYPES[o.typeId].model} cancelled; ${fmtM(depositShare)} deposit forfeited.`, 1, al.id);
  return null;
}
export function processDeliveries(s: GameState): void {
  for (const o of [...s.market.orders]) {
    if (s.time < o.nextDeliveryAt) continue;
    const al = s.airlines[o.airlineId];
    const t = AIRCRAFT_TYPES[o.typeId];
    if (!al || al.bankrupt) { s.market.orders = s.market.orders.filter((x) => x !== o); continue; }
    const grounded = s.world.events.some((e) => e.effects.deliveryDelayDays && (e.scope.aircraftType === t.id || e.scope.global));
    if (grounded) { o.nextDeliveryAt += 7 * DAY; continue; }
    const pay = o.unitPrice * 0.9;
    let ownership: Aircraft['ownership'] = 'owned';
    let loanId: string | undefined;
    if (o.financing === 'loan') {
      const loan = takeLoan(s, al, pay * 0.85, 144, 'aircraft', `Aircraft loan ${t.model}`);
      if (typeof loan === 'string') {
        if (al.cash < pay) { o.nextDeliveryAt += 14 * DAY; if (al.isPlayer) addNews(s, 'market', 'Delivery postponed', `Financing for ${t.model} unavailable: ${loan}`, 2, al.id); continue; }
      } else { ownership = 'financed'; loanId = loan.id; }
    }
    if (al.cash < pay && ownership !== 'financed') { o.nextDeliveryAt += 14 * DAY; if (al.isPlayer) addNews(s, 'market', 'Delivery postponed', `Insufficient cash (${fmtM(pay)}) to take delivery of ${t.model}.`, 2, al.id); continue; }
    post(s, al, 'aircraft_purchase', -pay, `Delivery payment ${t.model}`);
    const ac = makeAircraft(s, al, t, { location: o.deliveryAirport, ownership, price: o.unitPrice, cabin: o.cabin, condition: 100, flightHours: 0, cycles: 0 });
    ac.loanId = loanId;
    o.deliveredCount++;
    o.nextDeliveryAt += o.intervalDays * DAY;
    if (al.isPlayer) addNews(s, 'airline', `New aircraft delivered: ${ac.registration}`, `${t.manufacturer} ${t.model} delivered at ${o.deliveryAirport}. It is ready to be scheduled.`, 2, al.id, `aircraft:${ac.id}`);
    if (o.deliveredCount >= o.count) s.market.orders = s.market.orders.filter((x) => x !== o);
  }
  // lease deliveries
  for (const ac of Object.values(s.aircraft)) {
    if (ac.status === 'delivery' && ac.deliveryAt && s.time >= ac.deliveryAt) {
      ac.status = 'active'; ac.location = ac.deliveryAirport ?? ac.location; ac.genUntil = s.time;
      const al = s.airlines[ac.ownerId];
      if (al?.isPlayer) addNews(s, 'airline', `Aircraft delivered: ${ac.registration}`, `${acType(ac).model} is now available at ${ac.location}.`, 2, al.id, `aircraft:${ac.id}`);
    }
  }
}

/* ------------------------------------------------------------------ leasing */
export function leaseQuote(s: GameState, t: AircraftType, months: number, ageY = 2) {
  const monthly = t.leaseK * 1000 * s.market.leaseRateIndex * (1 - Math.min(0.6, ageY * 0.04)) * (months >= 96 ? 0.92 : months >= 48 ? 0.96 : 1.05);
  return { monthly, deposit: monthly * 2, deliveryDays: t.status === 'discontinued' ? 21 : 14 + Math.round((s.market.backlog[t.id] ?? 0) * 3) };
}
export function canLease(s: GameState, t: AircraftType, al: Airline): string | null {
  if (t.status === 'concept' || (t.status !== 'discontinued' && Date.UTC(t.entryYear, 0, 1) > s.time)) return 'Not yet in service - no lease aircraft available.';
  if (t.requiresTech && !hasUnlock(s, al.id, t.requiresTech)) return `Requires research unlock: ${t.requiresTech.replace('_', ' ')}.`;
  if (t.certifiedIn && !al.aocs.some((c) => t.certifiedIn!.includes(c))) return `Only certified for operators in ${t.certifiedIn.join(', ')}.`;
  return null;
}
export function leaseAircraft(s: GameState, al: Airline, typeId: string, months: number, base: string, cabin?: CabinConfig, immediate = false): Aircraft | string {
  const t = AIRCRAFT_TYPES[typeId];
  if (!t) return 'Unknown type.';
  const why = canLease(s, t, al); if (why) return why;
  if (months < 12 || months > 144) return 'Lease term must be 12-144 months.';
  const ageY = t.status === 'discontinued' ? Math.max(4, yearOf(s.time) - (t.productionEnd ?? 2015) + 3) : Math.min(3, Math.max(0, yearOf(s.time) - t.entryYear));
  const q = leaseQuote(s, t, months, ageY);
  if (al.cash < q.deposit + q.monthly) return `Need ${fmtM(q.deposit + q.monthly)} for security deposit and first month.`;
  const c = cabin ?? undefined;
  if (c) { const ci = validateCabin(t, c); if (ci.length) return ci[0]; }
  post(s, al, 'deposit', -q.deposit, `Lease security deposit ${t.model}`);
  const deliveryAt = immediate ? s.time : s.time + q.deliveryDays * DAY;
  const ac = makeAircraft(s, al, t, {
    builtAt: s.time - ageY * YEAR, location: base, ownership: 'leased', price: 0, cabin: c, status: immediate ? 'active' : 'delivery', deliveryAt,
    condition: Math.max(70, 98 - ageY * 2),
  });
  ac.lease = { monthly: q.monthly, startAt: deliveryAt, endAt: deliveryAt + months * 30.44 * DAY, minCondition: 60, deposit: q.deposit };
  if (al.isPlayer) addNews(s, 'market', `Lease signed: ${t.model}`, `${months}-month lease at ${fmtM(q.monthly)}/month. ${immediate ? 'Available now' : `Delivery in ${q.deliveryDays} days`} at ${base}.`, 1, al.id);
  return ac;
}

/* ------------------------------------------------------------------ used market */
export function refreshUsedMarket(s: GameState, count = 6): void {
  s.market.used = s.market.used.filter((u) => u.expiresAt > s.time);
  const candidates = AIRCRAFT_LIST.filter((t) => (t.status === 'in_service' && Date.UTC(t.entryYear, 0, 1) < s.time - 2 * YEAR) || t.status === 'discontinued').filter((t) => !t.requiresTech);
  const bigAirports = allAirports().filter((a) => category(a) >= 5);
  for (let i = 0; i < count && s.market.used.length < 40; i++) {
    const t = weightedPick(s, candidates, (x) => (x.category === 'narrowbody' ? 4 : x.category === 'regional' || x.category === 'turboprop' ? 2.5 : x.category === 'bizjet' ? 0.8 : 1.5));
    if (!t) continue;
    const maxAge = t.status === 'discontinued' ? Math.min(30, yearOf(s.time) - t.entryYear) : Math.min(15, yearOf(s.time) - t.entryYear);
    const minAge = t.status === 'discontinued' ? Math.max(1, yearOf(s.time) - (t.productionEnd ?? yearOf(s.time))) : 1;
    const age = randRange(s, minAge, Math.max(minAge + 0.5, maxAge));
    const condition = Math.round(Math.max(30, Math.min(95, 92 - age * 1.8 + randRange(s, -10, 8))));
    const tmp = { typeId: t.id, builtAt: s.time - age * YEAR, condition } as Aircraft;
    const value = aircraftMarketValue(s, tmp);
    s.market.used.push({
      id: newId(s, 'us'), typeId: t.id, builtAt: tmp.builtAt, flightHours: Math.round(age * randRange(s, 2200, 3600)),
      cycles: Math.round(age * randRange(s, 900, 2200)), condition, price: Math.round(value * randRange(s, 0.95, 1.12) / 1000) * 1000,
      seller: pick(s, ['Lessor portfolio sale', 'Airline fleet renewal', 'Bankruptcy liquidation', 'Broker listing', 'Leasing company return']),
      location: pick(s, bigAirports).id, listedAt: s.time, expiresAt: s.time + randInt(s, 20, 60) * DAY,
      inspected: false, hiddenIssues: Math.max(0, rand(s) - 0.55) * 2, leaseAvailable: chance(s, 0.5),
    });
  }
}
export function inspectListing(s: GameState, al: Airline, id: string): string | null {
  const u = s.market.used.find((x) => x.id === id);
  if (!u) return 'Listing no longer available.';
  if (u.inspected) return 'Already inspected.';
  const cost = 25000 + AIRCRAFT_TYPES[u.typeId].priceM * 400;
  if (al.cash < cost) return 'Insufficient cash for inspection.';
  post(s, al, 'maintenance', -cost, `Pre-purchase inspection ${AIRCRAFT_TYPES[u.typeId].model}`);
  u.inspected = true;
  const drop = Math.round(u.hiddenIssues * 18);
  if (drop > 0) { u.condition = Math.max(20, u.condition - drop); u.price = Math.round(u.price * (1 - drop / 150)); }
  return null;
}
export function negotiateUsed(s: GameState, id: string, offer: number): { result: 'accepted' | 'countered' | 'rejected'; price: number } {
  const u = s.market.used.find((x) => x.id === id);
  if (!u) return { result: 'rejected', price: 0 };
  const ratio = offer / u.price;
  if (ratio >= 0.97 || (ratio >= 0.9 && chance(s, (ratio - 0.88) * 6))) { u.price = Math.round(offer); return { result: 'accepted', price: u.price }; }
  if (ratio >= 0.8) { u.price = Math.round((u.price + offer) / 2 / 1000) * 1000; return { result: 'countered', price: u.price }; }
  return { result: 'rejected', price: u.price };
}
export function buyUsed(s: GameState, al: Airline, id: string, mode: 'buy' | 'lease', months = 36, financing: 'cash' | 'loan' = 'cash'): Aircraft | string {
  const u = s.market.used.find((x) => x.id === id);
  if (!u) return 'Listing no longer available.';
  const t = AIRCRAFT_TYPES[u.typeId];
  if (t.certifiedIn && !al.aocs.some((c) => t.certifiedIn!.includes(c))) return `Only certified for operators in ${t.certifiedIn.join(', ')}.`;
  const condition = u.inspected ? u.condition : Math.max(20, u.condition - Math.round(u.hiddenIssues * 18));
  if (mode === 'lease') {
    if (!u.leaseAvailable) return 'Seller does not offer a lease on this aircraft.';
    const ageY = (s.time - u.builtAt) / YEAR;
    const q = leaseQuote(s, t, months, ageY);
    if (al.cash < q.deposit) return `Need ${fmtM(q.deposit)} security deposit.`;
    post(s, al, 'deposit', -q.deposit, `Lease deposit used ${t.model}`);
    const ac = makeAircraft(s, al, t, { builtAt: u.builtAt, location: u.location, ownership: 'leased', price: 0, condition, flightHours: u.flightHours, cycles: u.cycles });
    ac.lease = { monthly: q.monthly, startAt: s.time, endAt: s.time + months * 30.44 * DAY, minCondition: 50, deposit: q.deposit };
    s.market.used = s.market.used.filter((x) => x !== u);
    return ac;
  }
  let ownership: Aircraft['ownership'] = 'owned'; let loanId: string | undefined;
  if (financing === 'loan') {
    const loan = takeLoan(s, al, u.price * 0.75, 96, 'aircraft', `Aircraft loan ${t.model} (used)`);
    if (typeof loan === 'string') return loan;
    ownership = 'financed'; loanId = loan.id;
  }
  if (al.cash < u.price) return `Insufficient cash (${fmtM(u.price)} needed).`;
  post(s, al, 'aircraft_purchase', -u.price, `Purchase used ${t.model} from ${u.seller}`);
  const ac = makeAircraft(s, al, t, { builtAt: u.builtAt, location: u.location, ownership, price: u.price, condition, flightHours: u.flightHours, cycles: u.cycles });
  ac.loanId = loanId;
  s.market.used = s.market.used.filter((x) => x !== u);
  if (al.isPlayer) addNews(s, 'airline', `Used aircraft acquired: ${ac.registration}`, `${t.model} (${((s.time - u.builtAt) / YEAR).toFixed(1)} years old, condition ${condition}%) is available at ${u.location}.`, 1, al.id, `aircraft:${ac.id}`);
  return ac;
}

/* ------------------------------------------------------------------ disposal */
export function disposalQuote(s: GameState, ac: Aircraft) {
  const t = acType(ac);
  if (ac.ownership === 'leased') {
    const remainingMonths = Math.max(0, ((ac.lease?.endAt ?? s.time) - s.time) / (30.44 * DAY));
    const early = remainingMonths * (ac.lease?.monthly ?? 0) * 0.5;
    const condPenalty = Math.max(0, (ac.lease?.minCondition ?? 60) - ac.condition) * t.priceM * 1e6 * 0.002;
    return { kind: 'return' as const, proceeds: (ac.lease?.deposit ?? 0) - early - condPenalty, earlyPenalty: early, condPenalty };
  }
  const value = aircraftMarketValue(s, ac) * 0.95;
  const loan = ac.loanId ? s.airlines[ac.ownerId].loans.find((l) => l.id === ac.loanId) : undefined;
  return { kind: 'sale' as const, proceeds: value, loanPayoff: loan?.balance ?? 0, scrap: scrapValue(t) };
}
export function disposeAircraft(s: GameState, acId: string, mode: 'sell' | 'scrap' | 'return'): string | null {
  const ac = s.aircraft[acId];
  if (!ac) return 'Aircraft not found.';
  if (ac.currentFlightId) return 'Aircraft is currently flying. Try again after it lands.';
  const al = s.airlines[ac.ownerId];
  const t = acType(ac);
  const q = disposalQuote(s, ac);
  if (ac.ownership === 'leased') {
    if (mode !== 'return') return 'Leased aircraft can only be returned to the lessor.';
    if (q.kind === 'return') {
      if (q.proceeds >= 0) post(s, al, 'other_income', q.proceeds, `Lease deposit refund ${ac.registration}`);
      else post(s, al, 'penalty', q.proceeds, `Lease return penalties ${ac.registration}`);
    }
  } else {
    let proceeds = mode === 'scrap' ? scrapValue(t) : q.proceeds;
    post(s, al, 'aircraft_sale', proceeds, `${mode === 'scrap' ? 'Scrapped' : 'Sold'} ${ac.registration} (${t.model})`);
    const gain = proceeds - ac.bookValue;
    post(s, al, gain >= 0 ? 'other_income' : 'other_expense', gain, `Book ${gain >= 0 ? 'gain' : 'loss'} on disposal (non-cash)`, undefined, true);
    if (ac.loanId) {
      const loan = al.loans.find((l) => l.id === ac.loanId);
      if (loan) { post(s, al, 'loan_repay', -loan.balance, `Loan payoff ${ac.registration}`); al.loans = al.loans.filter((l) => l !== loan); }
    }
  }
  removeAircraft(s, acId);
  if (al.isPlayer) addNews(s, 'airline', `${ac.registration} left the fleet`, `${t.model} ${mode === 'return' ? 'returned to lessor' : mode === 'scrap' ? 'scrapped' : 'sold'}.`, 1, al.id);
  return null;
}
export function removeAircraft(s: GameState, acId: string): void {
  for (const f of Object.values(s.flights)) if (f.aircraftId === acId) delete s.flights[f.id];
  delete s.aircraft[acId];
}

/** Monthly market evolution. */
export function marketMonthly(s: GameState): void {
  const fuelRatio = s.world.fuel.price / s.world.fuel.base;
  for (const t of AIRCRAFT_LIST) {
    const cur = s.market.priceIndex[t.id] ?? 1;
    const efficientBonus = t.noise === 14 ? (fuelRatio - 1) * 0.05 : -(fuelRatio - 1) * 0.06;
    const econ = (s.world.economy.global - 1) * 0.15;
    const backlog = (s.market.backlog[t.id] ?? 0) * 0.004;
    const target = 1 + efficientBonus + econ + backlog;
    s.market.priceIndex[t.id] = Math.max(0.7, Math.min(1.35, cur + (target - cur) * 0.2 + (rand(s) - 0.5) * 0.01));
    s.market.backlog[t.id] = Math.max(0, (s.market.backlog[t.id] ?? 0) * 0.93 - 0.05);
  }
  s.market.leaseRateIndex = Math.max(0.75, Math.min(1.4, s.market.leaseRateIndex + (s.world.economy.global - 1) * 0.03 + (rand(s) - 0.5) * 0.02));
}

export function orderableTypes(s: GameState, al: Airline): AircraftType[] {
  return AIRCRAFT_LIST.filter((t) => !canOrderNew(s, t, al));
}
export function leasableTypes(s: GameState, al: Airline): AircraftType[] {
  return AIRCRAFT_LIST.filter((t) => !canLease(s, t, al));
}
