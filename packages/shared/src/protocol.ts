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
  | { t: 'place'; x: number; y: number; z: number; item: string; seq: number; target?: Vec3 }
  /** Melee hit on a creature with the given held item (server checks reach, cooldown, ownership). */
  | { t: 'attack'; creature: number; item: string | null; seq: number }
  /** Ranged shot along a direction from the player's eye. */
  | { t: 'shoot'; dir: Vec3; item: string; seq: number }
  | { t: 'respawn' }
  /** Exosuit choice + looks (multiplayer loadouts are free; abilities validated server-side). */
  | { t: 'loadout'; suit: string; look: { primary: number; accent: number; helmet: number } }
  | { t: 'ability'; ability: string; rank: number; pos: Vec3; dir: Vec3 }
  /** Spend account progression (server-validated). */
  | { t: 'rank_ability'; ability: string }
  | { t: 'upgrade_weapon'; item: string }
  /** Squad operations (one per room at a time). */
  | { t: 'op_start'; type: string; difficulty: number }
  | { t: 'op_abandon' }
  | { t: 'op_interact' }
  | { t: 'trade_offer'; to: string; give: TradeItem[]; want: TradeItem[] }
  | { t: 'trade_respond'; id: number; accept: boolean }
  | { t: 'craft'; recipe: string; seq: number }
  | { t: 'eat'; slot: number; seq: number }
  /** Rearrange two inventory slots (including the offhand). */
  | { t: 'swap'; a: number; b: number }
  /** Feed the held treat to a wild creature (taming). */
  | { t: 'tame'; creature: number; slot: number }
  /** Deploy the companion droid in a slot, or command companions. */
  | { t: 'droid'; slot: number }
  | { t: 'companions'; cmd: 'sit' | 'follow' | 'dismiss' }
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
      /** Day/night cycle position 0..1. */
      time: number;
    }
  /** Creatures: [id, kind, x, y, z, yaw, flags, health %, variant]; projectiles: [id, x, y, z, colour]. */
  | { t: 'creatures'; list: [number, number, number, number, number, number, number, number, number][]; proj?: [number, number, number, number, number][] }
  /** One-off creature effects: deaths (death animation), shield blocks, repairs. */
  | { t: 'cfx'; fx: CreatureFx[] }
  | { t: 'vitals'; health: number; hunger: number; dead: boolean }
  | { t: 'env'; time: number }
  | { t: 'shot'; from: string; origin: Vec3; dir: Vec3; dist: number; item?: string }
  | { t: 'zap'; from: Vec3; to: Vec3; color: number }
  | { t: 'heal_fx'; pos: Vec3 }
  /** Another player's ability effect (for visuals) and suit appearance. */
  | { t: 'fx'; from: string; ability: string; pos: Vec3; radius: number; color: number }
  | { t: 'look'; id: string; suit: string; look: { primary: number; accent: number; helmet: number } }
  /** Server-side exosuit state for the receiving player. */
  | { t: 'exo'; energy: number; shield: number; overshield: number; veil: number }
  /** Batched block changes (structures stamped by operations). */
  | { t: 'blocks'; list: [number, number, number, number][] }
  /** Squad operation state for the HUD (null = none). */
  | { t: 'op'; op: SquadOpView | null }
  /** Account progression snapshot (XP, rank, ability ranks, weapon levels, credits). */
  | { t: 'progress'; progression: unknown; credits: number; gained?: { xp: number; credits: number; ranks: number } }
  | { t: 'trade_offer'; id: number; from: { id: string; name: string }; give: TradeItem[]; want: TradeItem[] }
  | { t: 'trade_result'; id: number; status: 'sent' | 'accepted' | 'declined' | 'failed' | 'expired'; reason?: string }
  | { t: 'player_join'; player: PlayerState }
  | { t: 'player_leave'; id: string }
  | { t: 'players'; players: PlayerState[] }
  | { t: 'block'; x: number; y: number; z: number; block: number }
  | { t: 'reject'; seq: number; reason: string; x?: number; y?: number; z?: number; block?: number }
  | { t: 'correct'; pos: Vec3 }
  | { t: 'inventory'; inventory: InventorySnapshot }
  | { t: 'chat'; from: string; text: string }
  | { t: 'error'; message: string };

/** A creature effect for the renderer. */
export interface CreatureFx { k: 'death' | 'block' | 'repair'; id?: number; kind?: number; x: number; y: number; z: number; yaw?: number; variant?: number }

export type InventorySnapshot = ({ item: string; count: number } | null)[];
export interface TradeItem { item: string; count: number }
export interface SquadOpView {
  type: string; difficulty: number; status: string; text: string; owner: string;
  waypoint: Vec3 | null; captive: Vec3 | null; captiveFreed: boolean; bossId: number | null;
  bossHp: [number, number] | null;
}

export const PROTOCOL_VERSION = 5;
