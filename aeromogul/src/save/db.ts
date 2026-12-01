/** Minimal IndexedDB key-value wrapper with a localStorage fallback. */
const DB_NAME = 'aeromogul';
const STORE = 'saves';
let dbp: Promise<IDBDatabase> | null = null;

function hasIDB(): boolean { try { return typeof indexedDB !== 'undefined' && indexedDB !== null; } catch { return false; } }

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbp = null; reject(req.error); };
  });
  return dbp;
}
function tx<T>(mode: IDBTransactionMode, fn: (st: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}
export async function kvGet<T>(key: string): Promise<T | undefined> {
  if (!hasIDB()) { const v = localStorage.getItem('am:' + key); return v ? JSON.parse(v) : undefined; }
  return tx('readonly', (st) => st.get(key)) as Promise<T | undefined>;
}
export async function kvSet(key: string, value: unknown): Promise<void> {
  if (!hasIDB()) { localStorage.setItem('am:' + key, JSON.stringify(value)); return; }
  await tx('readwrite', (st) => st.put(value, key));
}
export async function kvDel(key: string): Promise<void> {
  if (!hasIDB()) { localStorage.removeItem('am:' + key); return; }
  await tx('readwrite', (st) => st.delete(key));
}
export async function kvKeys(): Promise<string[]> {
  if (!hasIDB()) return Object.keys(localStorage).filter((k) => k.startsWith('am:')).map((k) => k.slice(3));
  return (await tx('readonly', (st) => st.getAllKeys())).map(String);
}
/** For tests: reset connection. */
export function _resetDb(): void { dbp = null; }
