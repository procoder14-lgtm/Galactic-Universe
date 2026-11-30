import type { PlanetId } from './planets.js';

/** Wire protocol shared by the browser client and the authoritative server (JSON over WebSocket). */
export interface Vec3 { x: number; y: number; z: number }

export interface PlayerState {
  id: string;
  name: string;
  pos: Vec3;
  yaw: number;
  pitch: number;
}

export type ClientMessage =
  | { t: 'join'; name: string; room: string; protocol: number; token?: string }
  | { t: 'move'; pos: Vec3; yaw: number; pitch: number; seq: number }
  | { t: 'break'; x: number; y: number; z: number; seq: number }
  | { t: 'place'; x: number; y: number; z: number; item: string; seq: number }
  | { t: 'craft'; recipe: string; seq: number }
  | { t: 'eat'; slot: number; seq: number }
  | { t: 'chat'; text: string };

export type ServerMessage =
  | {
      t: 'welcome';
      id: string;
      seed: number;
      planet: PlanetId;
      players: PlayerState[];
      /** World modifications as [x, y, z, block] tuples. */
      edits: [number, number, number, number][];
      inventory: InventorySnapshot;
    }
  | { t: 'player_join'; player: PlayerState }
  | { t: 'player_leave'; id: string }
  | { t: 'players'; players: PlayerState[] }
  | { t: 'block'; x: number; y: number; z: number; block: number }
  | { t: 'reject'; seq: number; reason: string; x?: number; y?: number; z?: number; block?: number }
  | { t: 'correct'; pos: Vec3 }
  | { t: 'inventory'; inventory: InventorySnapshot }
  | { t: 'chat'; from: string; text: string }
  | { t: 'error'; message: string };

export type InventorySnapshot = ({ item: string; count: number } | null)[];

export const PROTOCOL_VERSION = 1;
