import { useSyncExternalStore } from 'react';

/**
 * Codex progress (read pages, bookmarks, finished guide steps, last page). Stored on this device in localStorage.
 * Accounts currently only sync game progression (XP, ranks, upgrades), so the Codex has no account sync yet.
 */
export interface CodexState { read: string[]; bookmarks: string[]; guide: string[]; last: string | null; seenIntro: boolean }
const KEY = 'galactic.codex.v1';
const empty = (): CodexState => ({ read: [], bookmarks: [], guide: [], last: null, seenIntro: false });

let state: CodexState = load();
const subs = new Set<() => void>();

function load(): CodexState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const v = JSON.parse(raw); return { ...empty(), ...v }; }
  } catch { /* private mode etc. */ }
  return empty();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  for (const s of subs) s();
}
const toggle = (list: string[], id: string, on?: boolean) => {
  const has = list.includes(id);
  if (on ?? !has) return has ? list : [...list, id];
  return list.filter((x) => x !== id);
};

export const codexStore = {
  get: () => state,
  subscribe(fn: () => void) { subs.add(fn); return () => subs.delete(fn); },
  markRead(id: string) { if (!state.read.includes(id) || state.last !== id) { state = { ...state, read: toggle(state.read, id, true), last: id }; save(); } },
  setRead(id: string, on: boolean) { state = { ...state, read: toggle(state.read, id, on) }; save(); },
  toggleBookmark(id: string) { state = { ...state, bookmarks: toggle(state.bookmarks, id) }; save(); },
  setGuideDone(id: string, on: boolean) { state = { ...state, guide: toggle(state.guide, id, on) }; save(); },
  seenIntro() { if (!state.seenIntro) { state = { ...state, seenIntro: true }; save(); } },
  reset() { state = empty(); save(); },
  /** For tests. */
  _reload() { state = load(); },
};

export function useCodex() { return useSyncExternalStore(codexStore.subscribe, codexStore.get, codexStore.get); }
