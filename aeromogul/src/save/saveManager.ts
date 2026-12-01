/**
 * Save system: multiple slots, autosave rotation, backups, checksums, export/import, versioning & migration.
 * Storage: IndexedDB (falls back to localStorage).
 */
import type { GameState } from '../sim/types';
import { kvDel, kvGet, kvKeys, kvSet } from './db';
import { migrate } from './migrations';
import { SAVE_VERSION } from '../sim/newGame';
import { invalidateNetwork, clearDemandCache } from '../sim/demand';
import { fmtDate } from '../sim/time';

export interface SlotInfo {
  id: string; name: string; kind: 'manual' | 'auto' | 'backup'; savedAt: number; gameTime: number; airline: string; cash: number;
  fleet: number; version: number; size: number;
}
interface SaveRecord { info: SlotInfo; data: string; checksum: string }

export function checksum(str: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); }
  return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16) + str.length.toString(16);
}
export function serialize(s: GameState): string { return JSON.stringify(s); }

function infoFor(s: GameState, id: string, name: string, kind: SlotInfo['kind'], size: number): SlotInfo {
  const al = s.airlines[s.playerId];
  return { id, name, kind, savedAt: Date.now(), gameTime: s.time, airline: al?.name ?? '?', cash: al?.cash ?? 0, fleet: Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId).length, version: SAVE_VERSION, size };
}

export async function saveGame(s: GameState, slotId: string, name?: string, kind: SlotInfo['kind'] = 'manual'): Promise<SlotInfo> {
  s.meta.lastRealTime = Date.now();
  const data = serialize(s);
  const sum = checksum(data);
  // backup previous version of this slot before overwriting
  const prev = await kvGet<SaveRecord>('slot:' + slotId);
  if (prev && kind === 'manual') await kvSet('slot:backup-' + slotId, { ...prev, info: { ...prev.info, id: 'backup-' + slotId, kind: 'backup', name: `${prev.info.name} (backup)` } });
  const info = infoFor(s, slotId, name ?? `${s.airlines[s.playerId]?.name} ${fmtDate(s.time)}`, kind, data.length);
  await kvSet('slot:' + slotId, { info, data, checksum: sum } satisfies SaveRecord);
  // verify write
  const check = await kvGet<SaveRecord>('slot:' + slotId);
  if (!check || check.checksum !== sum) throw new Error('Save verification failed.');
  await kvSet('last', slotId);
  return info;
}
let autoIdx = 0;
export async function autosave(s: GameState): Promise<SlotInfo> {
  autoIdx = (autoIdx % 3) + 1;
  return saveGame(s, `auto-${autoIdx}`, `Autosave ${autoIdx} - ${s.airlines[s.playerId]?.name}`, 'auto');
}
export async function listSlots(): Promise<SlotInfo[]> {
  const keys = (await kvKeys()).filter((k) => k.startsWith('slot:'));
  const out: SlotInfo[] = [];
  for (const k of keys) {
    try { const r = await kvGet<SaveRecord>(k); if (r?.info) out.push(r.info); } catch { /* unreadable slot is skipped */ }
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}
export async function lastSlotId(): Promise<string | undefined> { return kvGet<string>('last'); }

export function resetCaches(): void { invalidateNetwork(); clearDemandCache(); }

export function parseSave(data: string, expectedSum?: string): { state: GameState; log: string[] } {
  if (expectedSum && checksum(data) !== expectedSum) throw new Error('Checksum mismatch - save data is corrupted.');
  let raw: unknown;
  try { raw = JSON.parse(data); } catch { throw new Error('Save file is not valid JSON.'); }
  const r = migrate(raw as Record<string, unknown>);
  resetCaches();
  return r;
}
export async function loadGame(slotId: string): Promise<{ state: GameState; log: string[] }> {
  const rec = await kvGet<SaveRecord>('slot:' + slotId);
  if (!rec) throw new Error('Save slot not found.');
  try {
    const r = parseSave(rec.data, rec.checksum);
    await kvSet('last', slotId);
    return r;
  } catch (e) {
    const backup = await kvGet<SaveRecord>('slot:backup-' + slotId);
    if (backup) {
      const r = parseSave(backup.data, backup.checksum);
      r.log.unshift(`Primary save was unreadable (${(e as Error).message}); restored from backup.`);
      return r;
    }
    throw e;
  }
}
export async function deleteSlot(slotId: string): Promise<void> { await kvDel('slot:' + slotId); }

export function exportSave(s: GameState): string {
  const data = serialize(s);
  return JSON.stringify({ format: 'aeromogul-save', version: SAVE_VERSION, exportedAt: new Date().toISOString(), checksum: checksum(data), data });
}
export function importSave(text: string): { state: GameState; log: string[] } {
  let wrapper: { format?: string; data?: string; checksum?: string };
  try { wrapper = JSON.parse(text); } catch { throw new Error('File is not valid JSON.'); }
  if (wrapper.format === 'aeromogul-save' && typeof wrapper.data === 'string') return parseSave(wrapper.data, wrapper.checksum);
  // also accept a raw state
  return parseSave(text);
}
