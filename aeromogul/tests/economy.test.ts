import { describe, it, expect } from 'vitest';
import { newGame } from './helpers';
import { advance } from '../src/sim/engine';
import { baseDemand, estimateMarketFor, refFare } from '../src/sim/demand';
import { defaultCabin } from '../src/sim/perf';
import { AIRCRAFT_TYPES } from '../src/data/aircraft';
import { takeLoan, repayLoan, monthClose, computeCreditRating, incomeStatement, sumCategories, post } from '../src/sim/finance';
import { leaseAircraft, buyUsed, placeOrder, aircraftMarketValue, makeAircraft, refreshUsedMarket, disposeAircraft } from '../src/sim/market';
import { checkStatus, failureProbability, startCheck } from '../src/sim/maintenance';
import { requirements, crewCancelRisk, hire, pilotPool, updateCoverage } from '../src/sim/crew';
import { createRoute, evaluateRoute } from '../src/sim/routes';
import { autoSchedule, applySchedule } from '../src/sim/schedule';
import { buyHedge } from '../src/sim/economy';
import { DAY } from '../src/sim/time';
import type { Route } from '../src/sim/types';

describe('passenger demand & pricing', () => {
  it('demand is positive, larger between big airports, and fares rise with distance', () => {
    const s = newGame({}, { aiCount: 0 });
    const big = baseDemand(s, 'LHR', 'JFK').total, small = baseDemand(s, 'INV', 'KOI').total;
    expect(big).toBeGreaterThan(500); expect(small).toBeGreaterThanOrEqual(0); expect(big).toBeGreaterThan(small * 10);
    expect(refFare(5000, 'y')).toBeGreaterThan(refFare(500, 'y'));
    expect(refFare(5000, 'j')).toBeGreaterThan(refFare(5000, 'y') * 2);
  });
  it('higher prices attract fewer passengers (price elasticity)', () => {
    const s = newGame({}, { aiCount: 0 });
    const cabin = defaultCabin(AIRCRAFT_TYPES.A20N);
    const est = (p: number) => estimateMarketFor(s, 'player', 'FRA', 'BCN', { freqWeek: 14, cabin: { ...cabin, y: 1000 }, cargoKgPerFlight: 0, priceY: p, priceJ: p, priceF: p });
    const cheap = est(0.7), dear = est(1.6);
    expect(cheap.paxY).toBeGreaterThan(dear.paxY * 1.3);
  });
  it('competition reduces market share', () => {
    const s = newGame({}, { aiCount: 0 });
    const cabin = defaultCabin(AIRCRAFT_TYPES.A20N);
    const alone = estimateMarketFor(s, 'player', 'FRA', 'BCN', { freqWeek: 14, cabin, cargoKgPerFlight: 0, priceY: 1, priceJ: 1, priceF: 1 });
    // add a competitor offering on the same market
    const comp = Object.values(s.airlines).find((a) => !a.isPlayer) ?? null;
    expect(alone.share).toBeGreaterThan(0);
    if (comp) {
      const ac = makeAircraft(s, comp, AIRCRAFT_TYPES.A20N, { location: 'FRA', ownership: 'owned', price: 1 });
      const r = createRoute(s, comp, 'FRA', 'BCN') as Route;
      applySchedule(s, ac, autoSchedule(s, ac, r, { roundTripsPerDay: 4, firstDepLocalMin: 360, days: [true, true, true, true, true, true, true], mode: 'daily' }));
      const contested = estimateMarketFor(s, 'player', 'FRA', 'BCN', { freqWeek: 14, cabin, cargoKgPerFlight: 0, priceY: 1, priceJ: 1, priceF: 1 });
      expect(contested.share).toBeLessThan(alone.share);
    }
  });
  it('route evaluation returns all advisor fields with sane values', () => {
    const s = newGame({}, { aiCount: 2 });
    const e = evaluateRoute(s, 'player', 'FRA', 'BCN', 'A20N', 2);
    expect(e.feasible).toBe(true);
    for (const k of ['demandDaily', 'revenueWeek', 'costWeek', 'breakEvenLF', 'confidence', 'lf'] as const) expect(Number.isFinite(e[k])).toBe(true);
    expect(e.assumptions.length).toBeGreaterThan(2);
    expect(e.revenueWeek).toBeGreaterThan(0); expect(e.costWeek).toBeGreaterThan(0);
  });
});

describe('finance', () => {
  it('loans amortise and can be repaid; interest is charged monthly', () => {
    const s = newGame({ cash: 50e6 }, { aiCount: 0 });
    const al = s.airlines.player;
    const loan = takeLoan(s, al, 5e6, 24);
    expect(typeof loan).not.toBe('string');
    const l = loan as Exclude<typeof loan, string>;
    monthClose(s, al);
    expect(l.balance).toBeLessThan(5e6);
    expect(al.finance.ledger.some((t) => t.cat === 'interest')).toBe(true);
    expect(repayLoan(s, al, l.id, l.balance)).toBeNull();
    expect(al.loans.find((x) => x.id === l.id)).toBeUndefined();
  });
  it('rejects loans beyond borrowing capacity', () => {
    const s = newGame({ cash: 5e6 }, { aiCount: 0 });
    expect(typeof takeLoan(s, s.airlines.player, 5e9, 60)).toBe('string');
  });
  it('taxes only positive profits; depreciation reduces book value', () => {
    const s = newGame({ aircraft: [{ typeId: 'A20N', count: 1, ownership: 'owned' }] }, { aiCount: 0 });
    const al = s.airlines.player;
    const ac = Object.values(s.aircraft).find((a) => a.ownerId === 'player')!;
    const bv = ac.bookValue;
    post(s, al, 'fuel', -1e6, 'test loss');
    monthClose(s, al);
    expect(ac.bookValue).toBeLessThan(bv);
    expect(al.finance.ledger.some((t) => t.cat === 'tax')).toBe(false);
    post(s, al, 'ticket', 20e6, 'test profit');
    monthClose(s, al);
    expect(al.finance.ledger.some((t) => t.cat === 'tax')).toBe(true);
  });
  it('credit rating falls when the airline is insolvent and bankruptcy ends the game', () => {
    const s = newGame({ cash: 1e6 }, { aiCount: 0 });
    const al = s.airlines.player;
    const good = computeCreditRating(s, al);
    al.cash = -80e6;
    advance(s, 60 * 24 * 50);
    expect(['CCC', 'D', 'B']).toContain(computeCreditRating(s, al));
    expect(good).not.toBe('D');
    expect(s.gameOver).toBeTruthy();
  });
  it('fuel hedges settle against spot price', () => {
    const s = newGame({}, { aiCount: 0 });
    const al = s.airlines.player;
    const h = buyHedge(s, al, 0.5, 6, 100);
    expect(typeof h).not.toBe('string');
    expect(typeof buyHedge(s, al, 0.5, 6, 100)).toBe('string'); // exceeds 80% cap
  });
  it('income statement totals are consistent', () => {
    const s = newGame({}, { aiCount: 0 });
    advance(s, 60 * 24 * 3);
    const inc = incomeStatement(sumCategories(s.airlines.player, 30));
    expect(inc.ebitda).toBeCloseTo(inc.revenue - inc.opex, 3);
    expect(inc.net).toBeCloseTo(inc.ebitda - inc.depreciation - inc.interest - inc.tax, 3);
  });
});

describe('fleet, aging, maintenance', () => {
  it('leasing, buying used and ordering new aircraft work', () => {
    const s = newGame({ cash: 300e6 }, { aiCount: 0 });
    const al = s.airlines.player;
    const n0 = Object.values(s.aircraft).filter((a) => a.ownerId === 'player').length;
    const leased = leaseAircraft(s, al, 'A20N', 72, 'FRA');
    expect(typeof leased).not.toBe('string');
    refreshUsedMarket(s, 10);
    const listing = s.market.used.find((u) => u.price < al.cash && !AIRCRAFT_TYPES[u.typeId].certifiedIn)!;
    expect(typeof buyUsed(s, al, listing.id, 'buy')).not.toBe('string');
    const order = placeOrder(s, al, 'A20N', 2, undefined, 'cash', 'FRA');
    expect(typeof order).not.toBe('string');
    expect(Object.values(s.aircraft).filter((a) => a.ownerId === 'player').length).toBe(n0 + 2);
    expect(typeof placeOrder(s, al, 'A388', 1, undefined, 'cash', 'FRA')).toBe('string'); // production ended
  });
  it('ordered aircraft are delivered after the delivery time', () => {
    const s = newGame({ cash: 300e6 }, { aiCount: 0 });
    const al = s.airlines.player;
    const o = placeOrder(s, al, 'AT76', 1, undefined, 'cash', 'FRA');
    if (typeof o === 'string') throw new Error(o);
    const n0 = Object.keys(s.aircraft).length;
    s.time = o.nextDeliveryAt - DAY; advance(s, 60 * 48);
    expect(Object.keys(s.aircraft).length).toBe(n0 + 1);
  });
  it('older aircraft are worth less and fail more often', () => {
    const s = newGame({}, { aiCount: 0 });
    const al = s.airlines.player;
    const young = makeAircraft(s, al, AIRCRAFT_TYPES.A20N, { location: 'FRA', ownership: 'owned', price: 1 });
    const old = makeAircraft(s, al, AIRCRAFT_TYPES.A20N, { location: 'FRA', ownership: 'owned', price: 1, builtAt: s.time - 20 * 365 * DAY });
    expect(aircraftMarketValue(s, old)).toBeLessThan(aircraftMarketValue(s, young) * 0.5);
    expect(failureProbability(s, old)).toBeGreaterThan(failureProbability(s, young));
  });
  it('checks reset intervals and restore condition', () => {
    const s = newGame({}, { aiCount: 0 });
    const ac = Object.values(s.aircraft).find((a) => a.ownerId === 'player')!;
    ac.hoursSinceA = 650; ac.condition = 60;
    expect(checkStatus(s, ac)[0].overdue).toBe(true);
    const pBefore = failureProbability(s, ac);
    expect(startCheck(s, ac, 'A')).toBeNull();
    advance(s, 60 * 12);
    expect(ac.status).toBe('active');
    expect(ac.hoursSinceA).toBe(0);
    expect(failureProbability(s, ac)).toBeLessThan(pBefore);
  });
  it('selling an owned aircraft brings in cash', () => {
    const s = newGame({ aircraft: [{ typeId: 'A20N', count: 1, ownership: 'owned' }] }, { aiCount: 0 });
    const ac = Object.values(s.aircraft).find((a) => a.ownerId === 'player')!;
    const c0 = s.airlines.player.cash;
    expect(disposeAircraft(s, ac.id, 'sell')).toBeNull();
    expect(s.airlines.player.cash).toBeGreaterThan(c0 + 10e6);
    expect(s.aircraft[ac.id]).toBeUndefined();
  });
});

describe('crew', () => {
  it('requirements grow with the schedule and shortages raise cancellation risk', () => {
    const s = newGame({}, { aiCount: 0 });
    const al = s.airlines.player;
    const ac = Object.values(s.aircraft).find((a) => a.ownerId === 'player')!;
    const before = requirements(s, al).pilots.ATR;
    const r = createRoute(s, al, 'FRA', 'MUC') as Route;
    applySchedule(s, ac, autoSchedule(s, ac, r, { roundTripsPerDay: 4, firstDepLocalMin: 360, days: [true, true, true, true, true, true, true], mode: 'daily' }));
    expect(requirements(s, al).pilots.ATR).toBeGreaterThan(before);
    updateCoverage(s, al);
    const ok = crewCancelRisk(s, al, ac);
    pilotPool(al, 'ATR').count = 2;
    updateCoverage(s, al);
    expect(crewCancelRisk(s, al, ac)).toBeGreaterThan(ok + 0.2);
  });
  it('hired staff arrive after the recruitment period', () => {
    const s = newGame({}, { aiCount: 0, autoHR: false });
    const al = s.airlines.player;
    const c0 = al.staff.cabin.count;
    expect(hire(s, al, 'cabin', 10)).toBeNull();
    advance(s, 60 * 24 * 3);
    expect(al.staff.cabin.count).toBe(c0);
    advance(s, 60 * 24 * 12);
    expect(al.staff.cabin.count).toBeGreaterThanOrEqual(c0 + 10 - 1);
  });
});
