import { SAVE_VERSION, PLANETS, type InventorySnapshot, type PlanetId } from '@galactic/shared';
import type { GameMode, Vitals } from './survival.js';

export interface PlayerSave {
  pos: [number, number, number];
  yaw: number;
  pitch: number;
  vitals: Vitals;
  inventory: InventorySnapshot;
  selected: number;
}

export interface WorldSaveV2 {
  version: 2;
  id: string;
  name: string;
  seed: number;
  planet: PlanetId;
  mode: GameMode;
  createdAt: number;
  updatedAt: number;
  playTime: number;
  player: PlayerSave;
  /** chunkKey → flat [blockIndex, blockId, ...] */
  edits: Record<string, number[]>;
  /** posKey "x,y,z" → planted timestamp (ms of play time) */
  crops: Record<string, number>;
}

export type WorldSave = WorldSaveV2;

/** v1 saves (prototype format): no planet, mode, vitals or crops; edits as tuples. */
export interface WorldSaveV1 {
  version: 1;
  id: string;
  name: string;
  seed: number;
  createdAt: number;
  updatedAt: number;
  player: { pos: [number, number, number]; yaw: number; pitch: number; inventory: InventorySnapshot };
  edits: Record<string, [number, number][]>;
}

type AnySave = { version: number } & Record<string, unknown>;

const MIGRATIONS: Record<number, (s: AnySave) => AnySave> = {
  1: (raw) => {
    const s = raw as unknown as WorldSaveV1;
    const edits: Record<string, number[]> = {};
    for (const [k, list] of Object.entries(s.edits ?? {})) edits[k] = list.flat();
    const out: WorldSaveV2 = {
      version: 2,
      id: s.id,
      name: s.name,
      seed: s.seed,
      planet: 'verdania',
      mode: 'survival',
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      playTime: 0,
      player: { ...s.player, vitals: { health: 20, hunger: 20, stamina: 100 }, selected: 0 },
      edits,
      crops: {},
    };
    return out as unknown as AnySave;
  },
};

export class SaveError extends Error {}

/** Upgrade a save of any known version to the current one. Never mutates the input. */
export function migrateSave(input: unknown): WorldSave {
  if (!input || typeof input !== 'object' || typeof (input as AnySave).version !== 'number') {
    throw new SaveError('Not a GALACTIC UNIVERSE save');
  }
  let s = structuredClone(input) as AnySave;
  if (s.version > SAVE_VERSION) throw new SaveError(`Save version ${s.version} is newer than this game (${SAVE_VERSION}). Please update.`);
  while (s.version < SAVE_VERSION) {
    const m = MIGRATIONS[s.version];
    if (!m) throw new SaveError(`No migration from save version ${s.version}`);
    s = m(s);
  }
  const save = s as unknown as WorldSave;
  if (!PLANETS[save.planet]) save.planet = 'verdania';
  return save;
}

export function newWorldSave(opts: { id: string; name: string; seed: number; planet: PlanetId; mode: GameMode }): WorldSave {
  const now = Date.now();
  return {
    version: 2,
    ...opts,
    createdAt: now,
    updatedAt: now,
    playTime: 0,
    player: { pos: [NaN, NaN, NaN], yaw: 0, pitch: 0, vitals: { health: 20, hunger: 20, stamina: 100 }, inventory: [], selected: 0 },
    edits: {},
    crops: {},
  };
}

export function seedFromString(text: string): number {
  if (/^-?\d+$/.test(text.trim())) return Number(text.trim()) | 0;
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h | 0;
}
