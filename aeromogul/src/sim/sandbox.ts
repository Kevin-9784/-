/** Sandbox editor actions. Clearly separated from normal gameplay and optionally logged. */
import { AIRCRAFT_TYPES } from '../data/aircraft';
import type { GameState } from './types';
import { post, fmtM } from './finance';
import { makeAircraft, newPrice } from './market';
import { startEvent } from './events';
import { newId } from './rng';
import { DAY, HOUR } from './time';
import { TECHS } from './research';
import { bumpNetwork } from './demand';
import { removeAircraft } from './market';

export function sandboxLog(s: GameState, action: string): void {
  if (!s.settings.sandboxLogging) return;
  s.sandboxLog.unshift({ t: s.time, real: Date.now(), action });
  if (s.sandboxLog.length > 300) s.sandboxLog.pop();
}
function guard(s: GameState): string | null { return s.settings.sandboxEnabled ? null : 'Enable sandbox mode in Settings first.'; }

export const Sandbox = {
  addMoney(s: GameState, amount: number) { const g = guard(s); if (g) return g; post(s, s.airlines[s.playerId], 'sandbox', amount, 'Sandbox adjustment'); sandboxLog(s, `Cash ${amount >= 0 ? '+' : ''}${fmtM(amount)}`); return null; },
  setDebt(s: GameState, amount: number) {
    const g = guard(s); if (g) return g; const al = s.airlines[s.playerId];
    al.loans = amount > 0 ? [{ id: newId(s, 'ln'), principal: amount, balance: amount, ratePct: 6, termMonths: 120, monthsLeft: 120, monthlyPayment: amount * 0.0111, takenAt: s.time, kind: 'term', label: 'Sandbox debt' }] : [];
    sandboxLog(s, `Debt set to ${fmtM(amount)}`); return null;
  },
  spawnAircraft(s: GameState, typeId: string, airport: string, count = 1) {
    const g = guard(s); if (g) return g; const t = AIRCRAFT_TYPES[typeId]; if (!t) return 'Unknown type';
    for (let i = 0; i < count; i++) makeAircraft(s, s.airlines[s.playerId], t, { location: airport, ownership: 'owned', price: newPrice(s, t) });
    sandboxLog(s, `Spawned ${count}x ${t.model} at ${airport}`); return null;
  },
  removeAircraft(s: GameState, id: string) { const g = guard(s); if (g) return g; const ac = s.aircraft[id]; if (!ac) return 'Not found'; removeAircraft(s, id); bumpNetwork(s); sandboxLog(s, `Removed ${ac.registration}`); return null; },
  setCondition(s: GameState, id: string, cond: number) { const g = guard(s); if (g) return g; const ac = s.aircraft[id]; if (!ac) return 'Not found'; ac.condition = Math.max(0, Math.min(100, cond)); sandboxLog(s, `${ac.registration} condition ${cond}%`); return null; },
  setDemand(s: GameState, mult: number) { const g = guard(s); if (g) return g; s.settings.demandMult = Math.max(0.1, Math.min(5, mult)); sandboxLog(s, `Demand multiplier ${mult}`); return null; },
  setFuel(s: GameState, price: number) { const g = guard(s); if (g) return g; s.world.fuel.price = Math.max(100, Math.min(5000, price)); sandboxLog(s, `Fuel price $${price}/t`); return null; },
  setEconomy(s: GameState, v: number) { const g = guard(s); if (g) return g; s.world.economy.global = Math.max(0.5, Math.min(1.5, v)); sandboxLog(s, `Global economy index ${v}`); return null; },
  triggerEvent(s: GameState, type: string) {
    const g = guard(s); if (g) return g;
    const presets: Record<string, () => void> = {
      fuel_crisis: () => startEvent(s, { id: newId(s, 'ev'), type: 'fuel_crisis', title: 'Oil supply shock (sandbox)', description: 'Triggered from the sandbox editor.', startAt: s.time, endAt: s.time + 90 * DAY, scope: { global: true }, effects: { fuel: 1.6 }, severity: 3 }),
      recession: () => startEvent(s, { id: newId(s, 'ev'), type: 'recession', title: 'Global recession (sandbox)', description: 'Triggered from the sandbox editor.', startAt: s.time, endAt: s.time + 180 * DAY, scope: { global: true }, effects: { economy: 0.88, demand: 0.88 }, severity: 2 }),
      pandemic: () => startEvent(s, { id: newId(s, 'ev'), type: 'pandemic', title: 'Global health emergency (sandbox)', description: 'Triggered from the sandbox editor.', startAt: s.time, endAt: s.time + 120 * DAY, scope: { global: true }, effects: { demand: 0.45, cargo: 1.3 }, severity: 3 }),
      boom: () => startEvent(s, { id: newId(s, 'ev'), type: 'boom', title: 'Travel boom (sandbox)', description: 'Triggered from the sandbox editor.', startAt: s.time, endAt: s.time + 120 * DAY, scope: { global: true }, effects: { demand: 1.2, economy: 1.05 }, severity: 1 }),
    };
    const fn = presets[type]; if (!fn) return 'Unknown event'; fn(); sandboxLog(s, `Triggered event ${type}`); return null;
  },
  setReputation(s: GameState, v: number) { const g = guard(s); if (g) return g; const r = s.airlines[s.playerId].reputation; for (const k of ['safety', 'service', 'reliability', 'punctuality', 'satisfaction', 'awareness', 'loyalty'] as const) r[k] = v; r.overall = v; sandboxLog(s, `Reputation set to ${v}`); return null; },
  skipTime(s: GameState, hours: number, advance: (s: GameState, min: number) => void) { const g = guard(s); if (g) return g; advance(s, hours * 60); sandboxLog(s, `Skipped ${hours} h`); return null; },
  competitorCash(s: GameState, id: string, amount: number) { const g = guard(s); if (g) return g; const al = s.airlines[id]; if (!al) return 'Not found'; post(s, al, 'sandbox', amount, 'Sandbox'); sandboxLog(s, `${al.name} cash ${fmtM(amount)}`); return null; },
  closeAirport(s: GameState, id: string, hours: number) { const g = guard(s); if (g) return g; s.airports[id].closedUntil = s.time + hours * HOUR; s.airports[id].closedReason = 'Sandbox closure'; sandboxLog(s, `Closed ${id} for ${hours} h`); return null; },
  setAirportWeather(s: GameState, id: string, cond: 'storm' | 'clear') { const g = guard(s); if (g) return g; s.airports[id].weather = { ...s.airports[id].weather, cond, severity: cond === 'storm' ? 0.95 : 0 }; sandboxLog(s, `${id} weather ${cond}`); return null; },
  unlockResearch(s: GameState) { const g = guard(s); if (g) return g; for (const t of TECHS) s.research.completed[t.id] = s.time; s.research.active = []; sandboxLog(s, 'Unlocked all research'); return null; },
  setRegulation(s: GameState, v: number) { const g = guard(s); if (g) return g; s.settings.regulationIntensity = Math.max(0, Math.min(2, v)); sandboxLog(s, `Regulation intensity ${v}`); return null; },
  setTier(s: GameState, tier: number) { const g = guard(s); if (g) return g; s.progression.tier = Math.max(1, Math.min(6, tier)); sandboxLog(s, `Progression tier ${tier}`); return null; },
  bailout(s: GameState) { const al = s.airlines[s.playerId]; post(s, al, 'sandbox', Math.max(0, -al.cash) + 20e6, 'Sandbox bailout'); al.finance.negativeDays = 0; s.gameOver = null; al.bankrupt = false; s.settings.sandboxEnabled = true; sandboxLog(s, 'Bailout after bankruptcy'); return null; },
};
