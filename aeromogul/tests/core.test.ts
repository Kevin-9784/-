import { describe, it, expect } from 'vitest';
import { newGame } from './helpers';
import { advance } from '../src/sim/engine';
import { DAY, HOUR, MIN, weekStart, weekMinuteOf, SPEEDS } from '../src/sim/time';
import { distanceKm, interpolateGC, bearing } from '../src/sim/geo';
import { AIRCRAFT_TYPES } from '../src/data/aircraft';
import { legFeasibility, legPerformance, effectiveRange, defaultCabin, validateCabin, seatUnits } from '../src/sim/perf';
import { ap, derived, inCurfew, searchAirports, allAirports, parseAirportImport } from '../src/sim/world';

describe('time', () => {
  it('weekStart is a Monday 00:00 UTC and week minutes are consistent', () => {
    const t = Date.UTC(2027, 2, 17, 13, 45); // Wednesday
    const ws = weekStart(t);
    expect(new Date(ws).getUTCDay()).toBe(1);
    expect(new Date(ws).getUTCHours()).toBe(0);
    expect(weekMinuteOf(t)).toBe(2 * 1440 + 13 * 60 + 45);
  });
  it('advance moves game time exactly and runs daily closes', () => {
    const s = newGame({}, { aiCount: 1 });
    const t0 = s.time;
    advance(s, 60 * 24 * 3);
    expect(s.time - t0).toBe(3 * DAY);
    expect(s.airlines.player.finance.daily.length).toBe(3);
    advance(s, 7);
    expect(s.time - t0).toBe(3 * DAY + 7 * MIN);
  });
  it('speed table is increasing', () => {
    for (let i = 2; i < SPEEDS.length; i++) expect(SPEEDS[i]).toBeGreaterThan(SPEEDS[i - 1]);
  });
});

describe('geography & airports', () => {
  it('great-circle distance LHR-JFK is about 5,540 km', () => {
    const a = ap('LHR'), b = ap('JFK');
    expect(distanceKm(a.lat, a.lon, b.lat, b.lon)).toBeGreaterThan(5450);
    expect(distanceKm(a.lat, a.lon, b.lat, b.lon)).toBeLessThan(5650);
  });
  it('interpolation hits endpoints and bearing is westbound for LHR→JFK', () => {
    const a = ap('LHR'), b = ap('JFK');
    const p0 = interpolateGC(a.lat, a.lon, b.lat, b.lon, 0), p1 = interpolateGC(a.lat, a.lon, b.lat, b.lon, 1);
    expect(p0[0]).toBeCloseTo(a.lat, 4); expect(p1[1]).toBeCloseTo(b.lon, 4);
    const br = bearing(a.lat, a.lon, b.lat, b.lon);
    expect(br).toBeGreaterThan(260); expect(br).toBeLessThan(320);
  });
  it('database is substantial and searchable by IATA, ICAO, city and country', () => {
    expect(allAirports().length).toBeGreaterThan(450);
    expect(searchAirports('EGLL')[0].id).toBe('LHR');
    expect(searchAirports('JFK')[0].id).toBe('JFK');
    expect(searchAirports('Tokyo').map((a) => a.id)).toContain('HND');
    expect(searchAirports('Japan').length).toBeGreaterThan(5);
    for (const a of allAirports()) { expect(Math.abs(a.lat)).toBeLessThanOrEqual(90); expect(a.runwayM).toBeGreaterThan(300); }
  });
  it('curfews are evaluated in local time', () => {
    const s = newGame({}, { aiCount: 0 });
    // FRA (UTC+1) has a 23:00-06:00 local curfew
    expect(inCurfew(s, 'FRA', Date.UTC(2027, 0, 5, 23, 30))).toBe(true);  // 00:30 local
    expect(inCurfew(s, 'FRA', Date.UTC(2027, 0, 5, 10, 0))).toBe(false);
    expect(derived(s, 'LHR').cat).toBe(7);
  });
  it('imports custom airports and rejects invalid rows', () => {
    const r = parseAirportImport('ZZQ,ZZZQ,Test Field,Testville,DE,50.1,8.6,1,0.5,2100\nBAD,XXXX,Bad,Bad,XX,100,0');
    expect(r.airports.length).toBe(1);
    expect(r.errors.length).toBe(1);
    expect(r.airports[0].dataQuality).toBe('custom');
  });
});

describe('aircraft performance & route feasibility', () => {
  it('rejects routes beyond range and accepts within range', () => {
    const s = newGame({}, { aiCount: 0 });
    const al = s.airlines.player;
    expect(legFeasibility(s, AIRCRAFT_TYPES.AT76, 'LHR', 'JFK', undefined, al).ok).toBe(false);
    expect(legFeasibility(s, AIRCRAFT_TYPES.B789, 'LHR', 'JFK', undefined, al).ok).toBe(true);
  });
  it('enforces runway length and airport code (A380 at a small airport)', () => {
    const s = newGame({}, { aiCount: 0 });
    const r = legFeasibility(s, AIRCRAFT_TYPES.A388, 'LCY', 'FRA', undefined, s.airlines.player);
    expect(r.ok).toBe(false);
    expect(r.issues.join(' ')).toMatch(/runway|code/);
  });
  it('block time and fuel scale with distance; denser cabins reduce range', () => {
    const s = newGame({}, { aiCount: 0 });
    const t = AIRCRAFT_TYPES.A20N;
    const short = legPerformance(s, t, 'FRA', 'MUC'), long = legPerformance(s, t, 'FRA', 'LIS');
    expect(long.blockMin).toBeGreaterThan(short.blockMin);
    expect(long.fuelKg).toBeGreaterThan(short.fuelKg * 2);
    expect(short.blockMin).toBeGreaterThan(40); expect(short.blockMin).toBeLessThan(90);
    const dense = { ...defaultCabin(t), y: t.seatsMax, j: 0, f: 0, pitchY: 28 };
    expect(effectiveRange(t, dense)).toBeLessThan(effectiveRange(t, defaultCabin(t)));
  });
  it('validates cabin floor space and seat limits', () => {
    const t = AIRCRAFT_TYPES.A20N;
    expect(validateCabin(t, defaultCabin(t))).toEqual([]);
    expect(validateCabin(t, { ...defaultCabin(t), y: 300 }).length).toBeGreaterThan(0);
    expect(seatUnits({ ...defaultCabin(t), j: 10, f: 0, y: 0, pitchJ: 78 })).toBeGreaterThan(30);
  });
  it('eastbound transatlantic is faster than westbound (jet stream)', () => {
    const s = newGame({}, { aiCount: 0 });
    const east = legPerformance(s, AIRCRAFT_TYPES.B789, 'JFK', 'LHR'), west = legPerformance(s, AIRCRAFT_TYPES.B789, 'LHR', 'JFK');
    expect(east.blockMin).toBeLessThan(west.blockMin);
  });
  void HOUR;
});
