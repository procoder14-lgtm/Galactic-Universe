import { migrateSave, type WorldSave } from '@galactic/game-core';

/**
 * Minimal promise wrapper over IndexedDB (no dependency). Worlds are stored whole; a world is
 * usually a few KB to a few hundred KB because only player edits are saved, never terrain.
 */
const DB_NAME = 'galactic-universe';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error ?? new Error('IndexedDB unavailable')); };
    req.onblocked = () => reject(new Error('Storage is blocked by another open tab of the game.'));
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r ? r.result : (undefined as T));
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('Transaction aborted (storage may be full)'));
  }));
}

export interface WorldSummary { id: string; name: string; planet: string; mode: string; updatedAt: number; playTime: number; sizeBytes: number }

export async function listWorlds(): Promise<WorldSummary[]> {
  const all = await tx<unknown[]>('worlds', 'readonly', (s) => s.getAll());
  const out: WorldSummary[] = [];
  for (const raw of all) {
    try {
      const w = migrateSave(raw);
      out.push({ id: w.id, name: w.name, planet: w.planet, mode: w.mode, updatedAt: w.updatedAt, playTime: w.playTime, sizeBytes: JSON.stringify(w.edits).length + 2000 });
    } catch (e) {
      console.warn('Skipping unreadable save', e);
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadWorld(id: string): Promise<WorldSave | null> {
  const raw = await tx<unknown>('worlds', 'readonly', (s) => s.get(id));
  if (!raw) return null;
  const migrated = migrateSave(raw);
  // Keep a backup of the pre-migration data so an upgrade can never destroy a save.
  if ((raw as { version: number }).version !== migrated.version) {
    await tx('backups', 'readwrite', (s) => s.put({ key: `${id}@v${(raw as { version: number }).version}`, data: raw }));
  }
  return migrated;
}

let writing = Promise.resolve();
/** Serialised writes so autosave and manual save never interleave. */
export function saveWorld(w: WorldSave): Promise<void> {
  writing = writing.then(() => tx<void>('worlds', 'readwrite', (s) => { s.put(w); })).catch((e) => {
    console.error('Save failed', e);
    throw e;
  });
  return writing;
}

export function deleteWorld(id: string): Promise<void> {
  return tx('worlds', 'readwrite', (s) => { s.delete(id); });
}

export async function getKV<T>(key: string): Promise<T | undefined> {
  return tx<T>('kv', 'readonly', (s) => s.get(key));
}

export function setKV(key: string, value: unknown): Promise<void> {
  return tx('kv', 'readwrite', (s) => { s.put(value, key); });
}

export async function storageInfo(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  if (!navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  const persisted = (await navigator.storage.persisted?.()) ?? false;
  return { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted };
}

/** Asks the browser not to evict our saves under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

export function exportWorldFile(w: WorldSave) {
  const blob = new Blob([JSON.stringify(w)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${w.name.replace(/[^a-z0-9-_ ]/gi, '') || 'world'}.galactic.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function importWorldFile(file: File): Promise<WorldSave> {
  if (file.size > 20 * 1024 * 1024) throw new Error('File too large to be a world save');
  const w = migrateSave(JSON.parse(await file.text()));
  // Avoid overwriting an existing world with the same id.
  const existing = await tx<unknown>('worlds', 'readonly', (s) => s.get(w.id));
  if (existing) { w.id = crypto.randomUUID?.() ?? String(Date.now()); w.name += ' (imported)'; }
  await saveWorld(w);
  return w;
}
