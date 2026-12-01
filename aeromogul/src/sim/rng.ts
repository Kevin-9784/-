import type { GameState } from './types';

/** Mulberry32 PRNG with state stored in the game state so simulations are reproducible and save-safe. */
export function rand(s: GameState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function randRange(s: GameState, a: number, b: number): number { return a + (b - a) * rand(s); }
export function randInt(s: GameState, a: number, b: number): number { return Math.floor(randRange(s, a, b + 1)); }
export function chance(s: GameState, p: number): boolean { return rand(s) < p; }
export function pick<T>(s: GameState, arr: T[]): T { return arr[Math.floor(rand(s) * arr.length)]; }
export function gauss(s: GameState): number {
  const u = Math.max(1e-9, rand(s)); const v = rand(s);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export function weightedPick<T>(s: GameState, items: T[], w: (x: T) => number): T | undefined {
  let total = 0; for (const it of items) total += Math.max(0, w(it));
  if (total <= 0) return undefined;
  let r = rand(s) * total;
  for (const it of items) { r -= Math.max(0, w(it)); if (r <= 0) return it; }
  return items[items.length - 1];
}
/** Deterministic hash of a string to [0,1) - used for stable generated gameplay values. */
export function hash01(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function newId(s: GameState, prefix: string): string { return `${prefix}${(s.nextId++).toString(36)}`; }
