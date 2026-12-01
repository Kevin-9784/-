/** Offline / real-time progression with safe catch-up and a summary report. */
import type { Airline, CatchUpReport, GameState, TxnCategory } from './types';
import { advance } from './engine';
import { isIncome, isOperating, fmtM } from './finance';
import { checkStatus } from './maintenance';
import { HOUR, MIN } from './time';

export interface CatchUpPlan { gameMin: number; realSec: number; capped: boolean; warning?: string }

/** Decide how much game time to simulate for an absence. Robust against clock changes and corrupt timestamps. */
export function planCatchUp(s: GameState, nowReal: number): CatchUpPlan {
  const last = s.meta.lastRealTime;
  if (!s.settings.offlineProgress) return { gameMin: 0, realSec: 0, capped: false };
  if (!isFinite(last) || last <= 0) return { gameMin: 0, realSec: 0, capped: false, warning: 'Save had no valid timestamp; no offline time simulated.' };
  const realSec = (nowReal - last) / 1000;
  if (!isFinite(realSec)) return { gameMin: 0, realSec: 0, capped: false, warning: 'Invalid clock reading.' };
  if (realSec < 0) return { gameMin: 0, realSec, capped: false, warning: 'Your system clock moved backwards since the last session. No offline time was simulated.' };
  if (realSec < 30) return { gameMin: 0, realSec, capped: false };
  const rate = s.settings.realTime ? 1 : Math.max(0, Math.min(60, s.settings.offlineRate));
  let gameMin = (realSec * rate) / 60;
  const cap = Math.max(0, Math.min(24 * 30, s.settings.offlineMaxHours)) * 60;
  let capped = false;
  if (gameMin > cap) { gameMin = cap; capped = true; }
  return { gameMin: Math.floor(gameMin), realSec, capped };
}

function opTotals(al: Airline): { inc: number; exp: number } {
  let inc = 0, exp = 0;
  for (const d of al.finance.daily) { inc += d.revenue; exp += d.expenses; }
  for (const [k, v] of Object.entries(al.finance.today)) {
    const c = k as TxnCategory; if (!isOperating(c)) continue;
    if (isIncome(c)) inc += v as number; else exp -= v as number;
  }
  return { inc, exp };
}

export async function runCatchUp(s: GameState, gameMin: number, realSec: number, capped: boolean, onProgress?: (f: number) => void, chunkMin = 360): Promise<CatchUpReport> {
  const al = s.airlines[s.playerId];
  const start = s.time;
  const before = { ...al.stats };
  const t0 = opTotals(al);
  const newsBefore = s.news.length ? s.news[s.news.length - 1].t : 0;
  const evBefore = s.world.eventHistory.length;
  let done = 0;
  while (done < gameMin) {
    const step = Math.min(chunkMin, gameMin - done);
    advance(s, step);
    done += step;
    onProgress?.(done / gameMin);
    if (s.gameOver) break;
    await new Promise((r) => setTimeout(r, 0));
  }
  const t1 = opTotals(al);
  const after = al.stats;
  const report: CatchUpReport = {
    realElapsedSec: realSec, gameElapsedMin: done, capped, startTime: start, endTime: s.time,
    flightsCompleted: after.flightsTotal - before.flightsTotal,
    flightsDelayed: after.delayed - before.delayed,
    flightsCancelled: after.cancelled - before.cancelled,
    flightsOperated: after.flightsTotal - before.flightsTotal,
    revenue: t1.inc - t0.inc, expenses: t1.exp - t0.exp, net: (t1.inc - t0.inc) - (t1.exp - t0.exp),
    maintenanceDue: Object.values(s.aircraft).filter((a) => a.ownerId === al.id && checkStatus(s, a).some((c) => c.due)).map((a) => a.registration),
    events: s.world.eventHistory.slice(evBefore).map((e) => e.title),
    opportunities: s.advisor.recs.slice(0, 3).map((r) => r.title),
    warnings: [
      ...(al.cash < 0 ? [`Cash is negative (${fmtM(al.cash)}).`] : []),
      ...Object.entries(al.coverage).filter(([, v]) => v < 0.95).map(([k]) => `Staff shortage: ${k}`),
      ...s.news.filter((n) => n.t > newsBefore && n.priority >= 3).map((n) => n.title),
      ...(s.gameOver ? ['The airline went bankrupt while you were away.'] : []),
    ],
  };
  s.ui.lastReport = report;
  void HOUR; void MIN;
  return report;
}
