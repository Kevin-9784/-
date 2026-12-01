import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { newGame } from './helpers';
import { advance } from '../src/sim/engine';
import { planCatchUp, runCatchUp } from '../src/sim/offline';
import { saveGame, loadGame, exportSave, importSave, serialize, checksum, listSlots } from '../src/save/saveManager';
import { kvGet, kvSet } from '../src/save/db';
import { migrate } from '../src/save/migrations';
import { runAdvisor, approveRec } from '../src/sim/advisor';
import { startEvent, resolveDecision } from '../src/sim/events';
import { bankruptAirline } from '../src/sim/ai';
import { DAY, HOUR } from '../src/sim/time';
import { routeStats } from '../src/sim/routes';

describe('offline progression', () => {
  it('handles negative, invalid and excessive elapsed time safely', () => {
    const s = newGame({}, { aiCount: 0, offlineMaxHours: 10, offlineRate: 1 });
    s.meta.lastRealTime = Date.now() + 3600e3;
    expect(planCatchUp(s, Date.now()).gameMin).toBe(0);
    expect(planCatchUp(s, Date.now()).warning).toBeTruthy();
    s.meta.lastRealTime = NaN;
    expect(planCatchUp(s, Date.now()).gameMin).toBe(0);
    s.meta.lastRealTime = Date.now() - 1000 * 3600 * 24 * 30;
    const p = planCatchUp(s, Date.now());
    expect(p.capped).toBe(true); expect(p.gameMin).toBe(600);
    s.settings.offlineProgress = false;
    expect(planCatchUp(s, Date.now()).gameMin).toBe(0);
  });
  it('produces a catch-up report', async () => {
    const s = newGame({}, { aiCount: 1 });
    const t0 = s.time;
    const rep = await runCatchUp(s, 60 * 24, 3600, false, undefined, 240);
    expect(s.time - t0).toBe(DAY);
    expect(rep.gameElapsedMin).toBe(1440);
    expect(Number.isFinite(rep.net)).toBe(true);
    expect(rep.expenses).toBeGreaterThan(0);
  });
});

describe('save system', () => {
  it('round-trips a game through IndexedDB', async () => {
    const s = newGame({}, { aiCount: 2 });
    advance(s, 60 * 24 * 2);
    await saveGame(s, 'slot-t', 'Test save');
    const { state } = await loadGame('slot-t');
    expect(state.time).toBe(s.time);
    expect(Object.keys(state.aircraft).length).toBe(Object.keys(s.aircraft).length);
    expect(state.airlines.player.cash).toBeCloseTo(s.airlines.player.cash, 2);
    expect((await listSlots()).some((x) => x.id === 'slot-t')).toBe(true);
    // the loaded game keeps simulating
    advance(state, 60 * 6);
    expect(state.time).toBe(s.time + 6 * HOUR);
  });
  it('detects corruption and restores from backup', async () => {
    const s = newGame({}, { aiCount: 0 });
    await saveGame(s, 'slot-c', 'v1');
    advance(s, 60);
    await saveGame(s, 'slot-c', 'v2'); // v1 becomes the backup
    const rec = await kvGet<{ data: string; checksum: string; info: unknown }>('slot:slot-c');
    await kvSet('slot:slot-c', { ...rec!, data: rec!.data.slice(0, -50) + 'garbage' });
    const r = await loadGame('slot-c');
    expect(r.log.join(' ')).toMatch(/backup/);
    expect(r.state.time).toBe(s.time - 60 * 60000);
  });
  it('exports and imports save files; rejects garbage', () => {
    const s = newGame({}, { aiCount: 0 });
    const r = importSave(exportSave(s));
    expect(r.state.meta.id).toBe(s.meta.id);
    expect(() => importSave('not json')).toThrow();
    expect(() => importSave(JSON.stringify({ format: 'aeromogul-save', data: serialize(s), checksum: 'bad' }))).toThrow(/Checksum/);
    expect(checksum('abc')).not.toBe(checksum('abd'));
  });
  it('migrates old save versions and repairs invalid references', () => {
    const s = newGame({}, { aiCount: 0 });
    const raw = JSON.parse(serialize(s));
    raw.version = 1;
    for (const ac of Object.values<Record<string, unknown>>(raw.aircraft)) { delete ac.readyAt; delete ac.lastArrival; }
    for (const r of Object.values<Record<string, unknown>>(raw.routes)) delete r.flightBase;
    raw.aircraft.bogus = { ...Object.values<Record<string, unknown>>(raw.aircraft)[0], id: 'bogus', typeId: 'NOPE' };
    const { state, log } = migrate(raw);
    expect(state.version).toBeGreaterThan(1);
    expect(state.aircraft.bogus).toBeUndefined();
    expect(log.some((l) => /Migrated/.test(l))).toBe(true);
    for (const ac of Object.values(state.aircraft)) expect(typeof ac.readyAt).toBe('number');
    expect(() => migrate({ version: 999 })).toThrow();
  });
});

describe('advisor, AI and events', () => {
  it('advisor recommendations carry full reasoning and can be executed', () => {
    const s = newGame({ startAirport: 'MAN', homeCountry: 'GB' }, { aiCount: 1, eventFrequency: 0 });
    runAdvisor(s, true);
    expect(s.advisor.recs.length).toBeGreaterThan(0);
    for (const r of s.advisor.recs) {
      expect(r.recommendation.length).toBeGreaterThan(5);
      expect(r.reasoning.length).toBeGreaterThan(0);
      expect(r.confidence).toBeGreaterThan(0); expect(r.confidence).toBeLessThanOrEqual(1);
      expect(r.benefit && r.cost && r.horizon).toBeTruthy();
    }
    const open = s.advisor.recs.find((r) => r.action?.type === 'open_route')!;
    expect(open).toBeTruthy();
    expect(approveRec(s, open.id)).toBeNull();
    const acId = (open.action as { aircraftId: string }).aircraftId;
    expect(s.aircraft[acId].schedule.length).toBeGreaterThan(0);
    expect(s.advisor.log[0].status).toBe('approved');
  });
  it('AI competitors operate real flights and routes under the same rules', () => {
    const s = newGame({}, { aiCount: 3, eventFrequency: 0 });
    advance(s, 60 * 24 * 14);
    const ais = Object.values(s.airlines).filter((a) => !a.isPlayer);
    expect(ais.length).toBe(3);
    for (const al of ais) {
      expect(Object.values(s.routes).filter((r) => r.airlineId === al.id).length).toBeGreaterThan(2);
      expect(al.stats.flightsTotal).toBeGreaterThan(20);
      expect(Number.isFinite(al.cash)).toBe(true);
    }
    const r = Object.values(s.routes).find((x) => x.airlineId === ais[0].id)!;
    expect(routeStats(r, 14).flights).toBeGreaterThan(0);
  });
  it('competitor bankruptcy removes its operations and lists aircraft', () => {
    const s = newGame({}, { aiCount: 2, eventFrequency: 0 });
    const al = Object.values(s.airlines).find((a) => !a.isPlayer)!;
    bankruptAirline(s, al);
    expect(Object.values(s.aircraft).some((a) => a.ownerId === al.id)).toBe(false);
    expect(Object.values(s.routes).some((r) => r.airlineId === al.id)).toBe(false);
    advance(s, 60 * 24);
  });
  it('a fuel crisis raises fuel prices and creates a player decision', () => {
    const s = newGame({}, { aiCount: 0, eventFrequency: 0 });
    const p0 = s.world.fuel.price;
    startEvent(s, { id: 'e1', type: 'fuel_crisis', title: 'Test crisis', description: '', startAt: s.time, endAt: s.time + 120 * DAY, scope: { global: true }, effects: { fuel: 1.6 }, severity: 3 });
    expect(s.decisions.length).toBe(1);
    expect(resolveDecision(s, s.decisions[0].id, 'surcharge')).toBeNull();
    advance(s, 60 * 24 * 60);
    expect(s.world.fuel.price).toBeGreaterThan(p0 * 1.2);
  });
  it('airport closures cancel flights', () => {
    const s = newGame({}, { aiCount: 2, eventFrequency: 0 });
    advance(s, 60 * 24);
    const hub = Object.values(s.airlines).find((a) => !a.isPlayer)!.hubs[0];
    s.airports[hub].closedUntil = s.time + 30 * HOUR; s.airports[hub].closedReason = 'test';
    advance(s, 60 * 12);
    expect(Object.values(s.flights).some((f) => f.from === hub && f.actDep && f.actDep > s.time - 11 * HOUR)).toBe(false);
  });
});
