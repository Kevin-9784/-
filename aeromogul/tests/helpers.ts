import { createGame, DEFAULT_SETTINGS, PRESETS, type NewGameSetup } from '../src/sim/newGame';
import type { GameState } from '../src/sim/types';

export function setup(over: Partial<NewGameSetup> = {}, settings: Partial<typeof DEFAULT_SETTINGS> = {}): NewGameSetup {
  const p = PRESETS[0];
  return {
    airlineName: 'Test Air', iata: 'TA', icao: 'TST', slogan: 'Testing', colors: { primary: '#2563eb', secondary: '#ffffff', accent: '#f59e0b' },
    logo: { shape: 'circle', text: 'TA', icon: 'plane' }, homeCountry: 'DE', startAirport: 'FRA', cash: p.cash, debt: 0, reputation: p.reputation,
    aircraft: p.aircraft, staffing: 'auto', startDate: '2027-01-04', scenario: 'test', seed: 12345,
    settings: { ...DEFAULT_SETTINGS, aiCount: 3, ...settings }, ...over,
  };
}
export function newGame(over: Partial<NewGameSetup> = {}, settings: Partial<typeof DEFAULT_SETTINGS> = {}): GameState {
  return createGame(setup(over, settings));
}
