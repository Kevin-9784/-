/** Long-run integrity check: 120 game days with several AI airlines. */
import { it, expect } from 'vitest';
import { newGame } from './helpers';
import { advance } from '../src/sim/engine';
import { approveRec, runAdvisor } from '../src/sim/advisor';

it('simulation stays consistent over 120 days', () => {
  const s = newGame({ startAirport: 'MAN', homeCountry: 'GB' }, { aiCount: 5 });
  runAdvisor(s, true);
  for (const r of [...s.advisor.recs]) if (r.action?.type === 'open_route') approveRec(s, r.id);
  for (let d = 0; d < 120; d += 10) {
    advance(s, 60 * 24 * 10);
    for (const al of Object.values(s.airlines)) { expect(Number.isFinite(al.cash)).toBe(true); expect(Number.isFinite(al.reputation.overall)).toBe(true); }
    const keys = new Set<string>();
    for (const f of Object.values(s.flights)) {
      expect(s.aircraft[f.aircraftId]).toBeTruthy();
      expect(keys.has(f.legKey)).toBe(false); keys.add(f.legKey);
      expect(f.estArr).toBeGreaterThan(f.estDep);
    }
    for (const ac of Object.values(s.aircraft)) {
      // an aircraft is either on the ground somewhere or on exactly one flight
      if (ac.currentFlightId) { expect(ac.location).toBeNull(); expect(s.flights[ac.currentFlightId]?.aircraftId).toBe(ac.id); }
      const airborne = Object.values(s.flights).filter((f) => f.aircraftId === ac.id && f.actDep && !f.actArr);
      expect(airborne.length).toBeLessThanOrEqual(1);
      expect(ac.condition).toBeGreaterThan(0); expect(ac.cabin.y).toBeGreaterThanOrEqual(0);
    }
  }
  expect(s.airlines.player.stats.flightsTotal).toBeGreaterThan(100);
});
