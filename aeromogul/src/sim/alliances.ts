/** Alliances, codeshares and interline partnerships. */
import type { Airline, GameState } from './types';
import { chance, newId } from './rng';
import { post, fmtM } from './finance';
import { addNews } from './news';
import { bumpNetwork } from './demand';

export function fleetSize(s: GameState, airlineId: string): number { return Object.values(s.aircraft).filter((a) => a.ownerId === airlineId && a.status !== 'delivery').length; }

export function allianceEligibility(s: GameState, al: Airline, allianceId: string): { ok: boolean; reasons: string[]; chance: number } {
  const a = s.alliances.find((x) => x.id === allianceId);
  const reasons: string[] = [];
  if (!a) return { ok: false, reasons: ['Unknown alliance'], chance: 0 };
  if (al.allianceId) reasons.push('Leave your current alliance first.');
  if (al.reputation.overall < a.minReputation) reasons.push(`Reputation ${Math.round(al.reputation.overall)} below required ${a.minReputation}.`);
  const fs = fleetSize(s, al.id);
  if (fs < a.minFleet) reasons.push(`Fleet of ${fs} below required ${a.minFleet}.`);
  if (al.isPlayer && s.progression.tier < 3 && !s.settings.sandboxEnabled) reasons.push('Alliance membership unlocks at progression tier 3.');
  const chanceV = Math.max(0.2, Math.min(0.95, 0.5 + (al.reputation.overall - a.minReputation) / 40));
  return { ok: reasons.length === 0, reasons, chance: chanceV };
}
export function joinAlliance(s: GameState, al: Airline, allianceId: string): string | null {
  const el = allianceEligibility(s, al, allianceId);
  if (!el.ok) return el.reasons[0];
  const a = s.alliances.find((x) => x.id === allianceId)!;
  const fee = a.annualFeeM * 1e6 / 4;
  if (al.cash < fee) return `Entry fee ${fmtM(fee)} required.`;
  post(s, al, 'alliance', -fee, `${a.name} entry fee`);
  if (!chance(s, el.chance)) return `${a.name} members voted against your application. Improve your reputation and try again.`;
  a.members.push(al.id); al.allianceId = a.id;
  bumpNetwork(s);
  addNews(s, 'aviation', `${al.name} joins ${a.name}`, 'Passengers gain access to partner connections, shared lounges and loyalty benefits.', 2, al.id);
  return null;
}
export function leaveAlliance(s: GameState, al: Airline): void {
  const a = s.alliances.find((x) => x.id === al.allianceId);
  if (!a) return;
  a.members = a.members.filter((m) => m !== al.id); al.allianceId = null;
  al.reputation.loyalty = Math.max(0, al.reputation.loyalty - 5);
  bumpNetwork(s);
  addNews(s, 'aviation', `${al.name} leaves ${a.name}`, 'Partner benefits end immediately.', 1, al.id);
}
export function createAlliance(s: GameState, al: Airline, name: string, color: string): string | null {
  if (al.allianceId) return 'Leave your current alliance first.';
  if (s.progression.tier < 4 && !s.settings.sandboxEnabled) return 'Founding an alliance unlocks at progression tier 4.';
  const cost = 5e6;
  if (al.cash < cost) return `Founding costs ${fmtM(cost)}.`;
  post(s, al, 'alliance', -cost, `Founding of ${name}`);
  const a = { id: newId(s, 'all'), name, color, members: [al.id], founderId: al.id, minReputation: 50, minFleet: 5, annualFeeM: 1, reputation: al.reputation.overall };
  s.alliances.push(a); al.allianceId = a.id;
  addNews(s, 'aviation', `${al.name} founds ${name}`, 'A new airline alliance has been formed.', 2, al.id);
  return null;
}
export function inviteToAlliance(s: GameState, al: Airline, targetId: string): string | null {
  const a = s.alliances.find((x) => x.id === al.allianceId);
  if (!a || a.founderId !== al.id) return 'Only the alliance founder can invite members.';
  const t = s.airlines[targetId];
  if (!t || t.allianceId) return 'That airline is already in an alliance.';
  if (!chance(s, Math.max(0.1, 0.4 + (al.reputation.overall - t.reputation.overall) / 50))) return `${t.name} declined your invitation.`;
  a.members.push(t.id); t.allianceId = a.id;
  bumpNetwork(s);
  addNews(s, 'aviation', `${t.name} joins ${a.name}`, `Invited by ${al.name}.`, 1, al.id);
  return null;
}
export function proposeCodeshare(s: GameState, al: Airline, partnerId: string): string | null {
  const p = s.airlines[partnerId];
  if (!p || p.bankrupt) return 'Unknown partner.';
  if (al.codeshares.includes(partnerId)) return 'Codeshare already in place.';
  const fee = 250000;
  if (al.cash < fee) return `Setup costs ${fmtM(fee)}.`;
  post(s, al, 'alliance', -fee, `Codeshare negotiation with ${p.name}`);
  const accept = Math.max(0.15, Math.min(0.9, 0.45 + (al.reputation.overall - p.reputation.overall) / 60 + (al.allianceId && al.allianceId === p.allianceId ? 0.3 : 0)));
  if (!chance(s, accept)) return `${p.name} declined the codeshare proposal.`;
  al.codeshares.push(partnerId); p.codeshares.push(al.id);
  bumpNetwork(s);
  addNews(s, 'aviation', `Codeshare: ${al.name} & ${p.name}`, 'Connecting passengers can now book through itineraries on both networks.', 1, al.id);
  return null;
}
export function endCodeshare(s: GameState, al: Airline, partnerId: string): void {
  al.codeshares = al.codeshares.filter((x) => x !== partnerId);
  const p = s.airlines[partnerId]; if (p) p.codeshares = p.codeshares.filter((x) => x !== al.id);
  bumpNetwork(s);
}
/** Daily partner commissions and monthly alliance fees. */
export function allianceDaily(s: GameState, al: Airline): void {
  if (al.partnerPax > 0) post(s, al, 'codeshare', al.partnerPax * 6, `Codeshare/interline commissions (${Math.round(al.partnerPax)} partner pax/day)`);
}
export function allianceMonthly(s: GameState, al: Airline): void {
  const a = s.alliances.find((x) => x.id === al.allianceId);
  if (a) post(s, al, 'alliance', -a.annualFeeM * 1e6 / 12, `${a.name} membership fee`);
  for (const all of s.alliances) {
    const members = all.members.map((m) => s.airlines[m]).filter(Boolean);
    all.reputation = members.length ? members.reduce((x, m) => x + m.reputation.overall, 0) / members.length : 50;
  }
}
