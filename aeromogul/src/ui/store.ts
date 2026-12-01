/**
 * Game controller: owns the GameState, runs the real-time loop, autosaves and exposes a tiny
 * subscription API for React (useSyncExternalStore). Simulation logic lives in src/sim.
 */
import { useSyncExternalStore } from 'react';
import type { CatchUpReport, GameState, NewsItem } from '../sim/types';
import { advance } from '../sim/engine';
import { SPEEDS, MIN } from '../sim/time';
import { autosave, saveGame, loadGame, resetCaches } from '../save/saveManager';
import { planCatchUp, runCatchUp } from '../sim/offline';
import { onNews } from '../sim/news';
import { ensureRegistry } from '../sim/world';
import { computeMarkets } from '../sim/demand';
import { generateFlights } from '../sim/flights';
import { runAdvisor } from '../sim/advisor';

export type Page =
  | 'dashboard' | 'map' | 'airports' | 'routes' | 'flights' | 'timetable' | 'fleet' | 'market' | 'maintenance' | 'crew' | 'passengers'
  | 'cargo' | 'finance' | 'marketing' | 'research' | 'advisor' | 'competitors' | 'alliances' | 'infrastructure' | 'news' | 'analytics'
  | 'rankings' | 'achievements' | 'sandbox' | 'settings';

export interface UIState {
  screen: 'menu' | 'game' | 'catchup';
  page: Page;
  params: Record<string, string>;
  toasts: { id: number; text: string; kind: 'info' | 'error' | 'success' | 'news'; link?: string }[];
  catchUp: { progress: number; report: CatchUpReport | null; warning?: string } | null;
  saving: boolean;
  lastSaveAt: number;
  lastSaveError?: string;
  slotId: string;
  renderTime: number;
}

let state: GameState | null = null;
let ui: UIState = { screen: 'menu', page: 'dashboard', params: {}, toasts: [], catchUp: null, saving: false, lastSaveAt: 0, slotId: 'slot-1', renderTime: 0 };
let version = 0;
const listeners = new Set<() => void>();
let toastId = 1;
let pendingNotify = false;

function emit(): void { version++; listeners.forEach((l) => l()); }
export function notify(): void { emit(); }
function throttledNotify(): void {
  if (pendingNotify) return;
  pendingNotify = true;
  setTimeout(() => { pendingNotify = false; emit(); }, 220);
}
export function subscribe(l: () => void): () => void { listeners.add(l); return () => listeners.delete(l); }
export function getVersion(): number { return version; }
export function useVersion(): number { return useSyncExternalStore(subscribe, getVersion, getVersion); }
export function useGame(): { s: GameState; ui: UIState; v: number } {
  const v = useVersion();
  return { s: state as GameState, ui, v };
}
export function useUI(): UIState { useVersion(); return ui; }
export function game(): GameState { return state as GameState; }
export function hasGame(): boolean { return !!state; }
export function uiState(): UIState { return ui; }

export function navigate(page: Page, params: Record<string, string> = {}): void {
  ui = { ...ui, page, params };
  if (state) { try { localStorage.setItem('am:page', page); } catch { /* ignore */ } }
  emit();
}
export function setParams(params: Record<string, string>): void { ui = { ...ui, params: { ...ui.params, ...params } }; emit(); }
export function toast(text: string, kind: UIState['toasts'][number]['kind'] = 'info', link?: string): void {
  const id = toastId++;
  ui = { ...ui, toasts: [...ui.toasts.slice(-4), { id, text, kind, link }] };
  emit();
  setTimeout(() => { ui = { ...ui, toasts: ui.toasts.filter((t) => t.id !== id) }; emit(); }, kind === 'error' ? 6000 : 4200);
}

/** Run a mutation on the game state; shows the returned error (string) as a toast. */
export function act<T>(fn: (s: GameState) => T, success?: string): T {
  const r = fn(state as GameState);
  if (typeof r === 'string' && r) toast(r, 'error');
  else if (r && typeof r === 'object' && 'then' in (r as object)) { /* async */ }
  else if (success) toast(success, 'success');
  emit();
  return r;
}
/** Helper for actions returning an object or an error string. */
export function actResult<T>(fn: (s: GameState) => T | string, success?: string): T | null {
  const r = fn(state as GameState);
  emit();
  if (typeof r === 'string') { toast(r, 'error'); return null; }
  if (success) toast(success, 'success');
  return r;
}

/* ------------------------------------------------------------------ loop */
let raf = 0;
let last = 0;
let acc = 0;
let autosaveTimer = 0;
let unsubNews: (() => void) | null = null;

function frame(now: number): void {
  raf = requestAnimationFrame(frame);
  if (!state || ui.screen !== 'game') { last = now; return; }
  const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
  last = now;
  const s = state;
  if (s.gameOver) { s.paused = true; }
  if (!s.paused) {
    const rate = s.settings.realTime ? 1 : SPEEDS[s.speed] ?? 60;
    acc += (rate * dt) / 60; // game minutes
    const whole = Math.floor(acc);
    if (whole >= 1) {
      const t0 = performance.now();
      const budget = 30;
      let doneMin = 0;
      // advance in chunks within a time budget to keep the UI responsive
      while (doneMin < whole && performance.now() - t0 < budget) {
        const chunk = Math.min(whole - doneMin, 30);
        advance(s, chunk);
        doneMin += chunk;
      }
      acc -= whole; // drop any minutes we could not simulate in budget (sim slows instead of freezing)
      s.meta.playTimeSec += dt;
      throttledNotify();
    }
  }
  ui.renderTime = s.time + (s.paused ? 0 : acc * MIN);
  frameListeners.forEach((l) => l());
}
const frameListeners = new Set<() => void>();
export function onFrame(l: () => void): () => void { frameListeners.add(l); return () => frameListeners.delete(l); }

function startLoop(): void {
  cancelAnimationFrame(raf);
  last = performance.now();
  raf = requestAnimationFrame(frame);
  window.clearInterval(autosaveTimer);
  autosaveTimer = window.setInterval(() => { if (state && ui.screen === 'game') doAutosave(); }, Math.max(30, (state?.settings.autosaveMinutes ?? 2) * 60) * 1000);
  unsubNews?.();
  unsubNews = onNews((n: NewsItem) => {
    if (!state) return;
    if (n.airlineId === state.playerId || n.priority >= 3) {
      if (n.priority >= 2) toast(n.title, n.cat === 'emergency' ? 'error' : 'news', n.link);
    }
  });
}

export async function doAutosave(): Promise<void> {
  if (!state || ui.saving) return;
  ui = { ...ui, saving: true };
  try { await autosave(state); ui = { ...ui, saving: false, lastSaveAt: Date.now(), lastSaveError: undefined }; }
  catch (e) { ui = { ...ui, saving: false, lastSaveError: (e as Error).message }; }
  emit();
}
export async function manualSave(slotId: string, name?: string): Promise<void> {
  if (!state) return;
  ui = { ...ui, saving: true }; emit();
  try { await saveGame(state, slotId, name); ui = { ...ui, saving: false, lastSaveAt: Date.now(), slotId }; toast('Game saved.', 'success'); }
  catch (e) { ui = { ...ui, saving: false }; toast(`Save failed: ${(e as Error).message}`, 'error'); }
  emit();
}

/** Enter a game state (new or loaded). Runs offline catch-up when applicable. */
export async function enterGame(s: GameState, opts: { catchUp: boolean; log?: string[] } = { catchUp: false }): Promise<void> {
  resetCaches();
  state = s;
  ensureRegistry(s);
  computeMarkets(s);
  generateFlights(s);
  if (!s.advisor.lastRun) runAdvisor(s, true);
  s.paused = true;
  if (opts.log?.length) opts.log.forEach((l) => toast(l, 'info'));
  if (opts.catchUp) {
    const plan = planCatchUp(s, Date.now());
    if (plan.gameMin > 0 || plan.warning) {
      ui = { ...ui, screen: 'catchup', catchUp: { progress: 0, report: null, warning: plan.warning } };
      emit();
      if (plan.gameMin > 0) {
        const report = await runCatchUp(s, plan.gameMin, plan.realSec, plan.capped, (p) => { ui = { ...ui, catchUp: { ...ui.catchUp!, progress: p } }; emit(); });
        ui = { ...ui, catchUp: { progress: 1, report, warning: plan.warning } };
      }
      emit();
      startLoop();
      return;
    }
  }
  s.meta.lastRealTime = Date.now();
  let page: Page = 'dashboard';
  try { page = (localStorage.getItem('am:page') as Page) || 'dashboard'; } catch { /* ignore */ }
  ui = { ...ui, screen: 'game', page, params: {} };
  emit();
  startLoop();
}
export function finishCatchUp(): void {
  if (state) state.meta.lastRealTime = Date.now();
  ui = { ...ui, screen: 'game', catchUp: null, page: 'dashboard' };
  emit();
}
export async function loadSlot(slotId: string): Promise<void> {
  try {
    const { state: s, log } = await loadGame(slotId);
    ui = { ...ui, slotId: slotId.startsWith('auto') || slotId.startsWith('backup') ? 'slot-1' : slotId };
    await enterGame(s, { catchUp: true, log });
  } catch (e) { toast(`Could not load save: ${(e as Error).message}`, 'error'); }
}
export async function quitToMenu(): Promise<void> {
  if (state) await doAutosave();
  cancelAnimationFrame(raf);
  window.clearInterval(autosaveTimer);
  state = null;
  ui = { ...ui, screen: 'menu', page: 'dashboard' };
  emit();
}
export function setSpeed(i: number): void { if (!state) return; state.speed = i; state.paused = i === 0; emit(); }
export function togglePause(): void { if (!state) return; state.paused = !state.paused; if (!state.paused && state.speed === 0) state.speed = 1; emit(); }

// save when the tab is hidden / closed (best effort; IndexedDB writes usually complete on visibilitychange)
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && state && ui.screen === 'game') { state.meta.lastRealTime = Date.now(); doAutosave(); } });
  window.addEventListener('beforeunload', () => { if (state && ui.screen === 'game') { state.meta.lastRealTime = Date.now(); doAutosave(); } });
}
export function advanceNow(min: number): void { if (state) { advance(state, min); emit(); } }
