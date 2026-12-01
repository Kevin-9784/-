import type { GameState } from './types';
import { TECH_BY_ID, techAvailable, maxConcurrentResearch, researchSpeedFactor } from './research';
import { post, fmtM } from './finance';
import { addNews } from './news';

export function startResearch(s: GameState, techId: string): string | null {
  const t = TECH_BY_ID[techId];
  if (!t) return 'Unknown technology.';
  if (!techAvailable(s, techId)) return 'Prerequisites not met or already researched.';
  const al = s.airlines[s.playerId];
  if (al.staff.research.count < t.minStaff) return `Requires at least ${t.minStaff} R&D specialists (you have ${al.staff.research.count}).`;
  if (s.research.active.length >= maxConcurrentResearch(s)) return `Maximum ${maxConcurrentResearch(s)} concurrent projects (hire more R&D staff for more).`;
  if (al.cash < (t.costM * 1e6) / t.days * 14) return 'Insufficient cash to fund the project.';
  s.research.active.push({ id: techId, progress: 0, startedAt: s.time, fundingPerDay: (t.costM * 1e6) / t.days });
  return null;
}
export function cancelResearch(s: GameState, techId: string): void {
  s.research.active = s.research.active.filter((a) => a.id !== techId);
}
export function researchDaily(s: GameState): void {
  const al = s.airlines[s.playerId];
  const speed = researchSpeedFactor(s);
  for (const a of [...s.research.active]) {
    const t = TECH_BY_ID[a.id];
    if (al.cash < 0) continue; // paused while overdrawn
    post(s, al, 'research', -a.fundingPerDay * speed, `R&D: ${t.name}`);
    a.progress += speed / t.days;
    if (a.progress >= 1) {
      s.research.active = s.research.active.filter((x) => x !== a);
      s.research.completed[a.id] = s.time;
      addNews(s, 'player', `Research complete: ${t.name}`, `${t.description} Total invested ~${fmtM(t.costM * 1e6)}.`, 2, al.id);
    }
  }
}
