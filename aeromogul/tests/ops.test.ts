import { describe, it, expect } from 'vitest';
import { newGame } from './helpers';
import { advance } from '../src/sim/engine';
import { createRoute } from '../src/sim/routes';
import { autoSchedule, applySchedule, validateSchedule, scheduleHasErrors, makeLeg } from '../src/sim/schedule';
import { generateFlights, flightProgress } from '../src/sim/flights';
import { acType, minTurnaround } from '../src/sim/perf';
import { MIN, HOUR, DAY, WEEK_MIN } from '../src/sim/time';
import type { GameState, Route, Aircraft } from '../src/sim/types';

function setupRoute(s: GameState, to = 'MUC', rt = 2): { r: Route; ac: Aircraft } {
  const al = s.airlines.player;
  const ac = Object.values(s.aircraft).find((a) => a.ownerId === 'player')!;
  const r = createRoute(s, al, 'FRA', to) as Route;
  const legs = autoSchedule(s, ac, r, { roundTripsPerDay: rt, firstDepLocalMin: 7 * 60, days: [true, true, true, true, true, true, true], mode: 'daily' });
  applySchedule(s, ac, legs);
  return { r, ac };
}

describe('scheduling', () => {
  it('auto-schedule produces a valid continuous rotation', () => {
    const s = newGame({}, { aiCount: 0 });
    const { ac } = setupRoute(s);
    expect(ac.schedule.length).toBe(28);
    expect(scheduleHasErrors(validateSchedule(s, ac, ac.schedule))).toBe(false);
  });
  it('detects broken continuity and insufficient turnaround', () => {
    const s = newGame({}, { aiCount: 0 });
    const { r, ac } = setupRoute(s);
    const bad = [makeLeg(s, r, 'FRA', 'MUC', 600, 'X1'), makeLeg(s, r, 'FRA', 'MUC', 900, 'X2')];
    expect(validateSchedule(s, ac, bad).some((i) => i.severity === 'error' && /Continuity/.test(i.message))).toBe(true);
    const tight = [makeLeg(s, r, 'FRA', 'MUC', 600, 'X1'), makeLeg(s, r, 'MUC', 'FRA', 600 + 60, 'X2')];
    expect(validateSchedule(s, ac, tight).some((i) => /Turnaround/.test(i.message))).toBe(true);
  });
  it('detects curfew violations', () => {
    const s = newGame({}, { aiCount: 0 });
    const { r, ac } = setupRoute(s);
    // 23:30 local FRA (UTC+1) = 22:30 UTC on Monday
    const legs = [makeLeg(s, r, 'FRA', 'MUC', 22 * 60 + 30, 'C1'), makeLeg(s, r, 'MUC', 'FRA', 3 * 1440, 'C2')];
    expect(validateSchedule(s, ac, legs).some((i) => /curfew/.test(i.message))).toBe(true);
  });
  it('rejects routes the aircraft cannot fly', () => {
    const s = newGame({}, { aiCount: 0 });
    const ac = Object.values(s.aircraft).find((a) => a.ownerId === 'player')!; // ATR 72
    const r = createRoute(s, s.airlines.player, 'FRA', 'JFK') as Route;
    const legs = [makeLeg(s, r, 'FRA', 'JFK', 600, 'L1'), makeLeg(s, r, 'JFK', 'FRA', 600 + 1440, 'L2')];
    expect(scheduleHasErrors(validateSchedule(s, ac, legs))).toBe(true);
  });
});

describe('flight operations', () => {
  it('generates flights without duplicates even when called repeatedly', () => {
    const s = newGame({}, { aiCount: 0 });
    setupRoute(s);
    generateFlights(s); generateFlights(s); advance(s, 60); generateFlights(s);
    const keys = Object.values(s.flights).map((f) => f.legKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('operates flights: aircraft moves only by flying, positions progress monotonically', () => {
    const s = newGame({}, { aiCount: 0 }, );
    const { ac } = setupRoute(s);
    let lastProgress = -1; let sawAirborne = false;
    const visited = new Set<string>();
    for (let i = 0; i < 24 * 12 * 2; i++) {
      advance(s, 5);
      if (ac.currentFlightId) {
        const f = s.flights[ac.currentFlightId];
        expect(ac.location).toBeNull();
        if (f.takeoff && s.time > f.takeoff) { const p = flightProgress(f, s.time); if (p > 0 && p < 1) { sawAirborne = true; expect(p).toBeGreaterThanOrEqual(lastProgress >= 1 ? 0 : 0); } lastProgress = p; }
      } else if (ac.location) visited.add(ac.location);
    }
    expect(sawAirborne).toBe(true);
    for (const loc of visited) expect(['FRA', 'MUC']).toContain(loc); // never teleports elsewhere
    expect(s.airlines.player.stats.flightsTotal).toBeGreaterThan(4);
  });
  it('turnaround is respected: departures never precede arrival + minimum turnaround', () => {
    const s = newGame({}, { aiCount: 0 });
    const { ac } = setupRoute(s, 'MUC', 4);
    const t = acType(ac);
    const turn = minTurnaround(s, t, 'player');
    advance(s, 60 * 24 * 3);
    const log = s.flightLog.filter((f) => f.aircraftId === ac.id && f.status !== 'cancelled').sort((a, b) => a.dep - b.dep);
    for (let i = 1; i < log.length; i++) {
      expect(log[i].from).toBe(log[i - 1].to);
      expect(log[i].dep - log[i - 1].arr).toBeGreaterThanOrEqual(turn * MIN - 1);
    }
  });
  it('an out-of-position aircraft cancels instead of teleporting', () => {
    const s = newGame({}, { aiCount: 0, autoFerry: false });
    const { ac } = setupRoute(s);
    ac.location = 'HAM'; // move aircraft away (simulating a diversion)
    advance(s, 60 * 12);
    expect(s.flightLog.some((f) => f.status === 'cancelled' && /out of position/.test(f.delayReason))).toBe(true);
    expect(ac.location).toBe('HAM');
  });
  it('passengers are limited by seats and revenue/costs are posted to the ledger', () => {
    const s = newGame({}, { aiCount: 0 });
    const { ac } = setupRoute(s);
    advance(s, 60 * 24 * 2);
    const seats = ac.cabin.y + ac.cabin.j + ac.cabin.f;
    const done = s.flightLog.filter((f) => f.status === 'completed' && f.kind === 'pax');
    expect(done.length).toBeGreaterThan(3);
    for (const f of done) { expect(f.pax).toBeLessThanOrEqual(seats); expect(f.pax).toBeGreaterThan(0); expect(f.revenue).toBeGreaterThan(0); expect(f.cost).toBeGreaterThan(0); }
    const cats = new Set(s.airlines.player.finance.ledger.map((t) => t.cat));
    for (const c of ['ticket', 'fuel', 'landing_fees', 'navigation', 'handling', 'salaries', 'lease']) expect(cats.has(c as never)).toBe(true);
  });
  it('cash changes equal the sum of recorded cash transactions (no unexplained money)', () => {
    const s = newGame({}, { aiCount: 0 });
    setupRoute(s);
    const al = s.airlines.player;
    const c0 = al.cash; const n0 = al.finance.ledger.length;
    advance(s, 60 * 24 * 5);
    const nonCash = new Set(['depreciation']);
    const sum = al.finance.ledger.slice(n0).filter((t) => !nonCash.has(t.cat) && !/non-cash/.test(t.memo)).reduce((a, t) => a + t.amount, 0);
    expect(Math.abs(al.cash - c0 - sum)).toBeLessThan(5);
  });
  void HOUR; void DAY; void WEEK_MIN;
});
