import { Block, PLAYER, blockDef, itemDef, isSolid } from '@galactic/shared';
import type { Inventory } from './inventory.js';
import { aabbIntersectsBlock } from './physics.js';
import { hash3 } from './noise.js';
import type { GameMode } from './survival.js';
import type { World } from './world.js';
import { chestLoot } from './worldgen-structures.js';

/**
 * Authoritative gameplay rules shared by single-player and the multiplayer server.
 * The client calls these for instant feedback; the server calls the same functions to validate.
 */
export interface ActorState {
  /** Eye position. */
  eye: { x: number; y: number; z: number };
  /** Feet position (for "don't place a block inside yourself"). */
  feet: { x: number; y: number; z: number };
  mode: GameMode;
  inventory: Inventory;
}

export type RuleResult =
  | { ok: true; block: number; drops: { item: string; count: number }[] }
  | { ok: false; reason: string };

const REACH_SLACK = 1.5; // tolerance for latency between client and server

function inReach(a: ActorState, x: number, y: number, z: number): boolean {
  const dx = x + 0.5 - a.eye.x, dy = y + 0.5 - a.eye.y, dz = z + 0.5 - a.eye.z;
  return Math.hypot(dx, dy, dz) <= PLAYER.reach + REACH_SLACK;
}

export function dropsFor(block: number, x: number, y: number, z: number): { item: string; count: number }[] {
  const def = blockDef(block);
  if (block === Block.TallGrass) return hash3(5, x, y, z) < 0.35 ? [{ item: 'plant_fiber', count: 1 }] : [];
  if (def.drop === null) return [];
  if (block === Block.Grass && hash3(x * 31 + z, x, y, z) < 0.15) return [{ item: 'dirt', count: 1 }, { item: 'seeds', count: 1 }];
  if (block === Block.Leaves) {
    const r = hash3(7, x, y, z);
    return r < 0.08 ? [{ item: 'apple', count: 1 }] : r < 0.18 ? [{ item: 'stick', count: 1 }] : [];
  }
  if (block === Block.SupplyCrate) {
    const r = hash3(11, x, y, z);
    return [{ item: 'energy_cell', count: 2 }, { item: 'plasteel', count: 1 + (r < 0.5 ? 1 : 0) }, ...(r < 0.35 ? [{ item: 'neuro_core', count: 1 }] : []), ...(r < 0.08 ? [{ item: 'rift_shard', count: 1 }] : [])];
  }
  if (block === Block.Chest) return chestLoot(x, y, z);
  if (block === Block.Wheat) return [{ item: 'wheat', count: 1 }, { item: 'seeds', count: 1 + (hash3(3, x, y, z) < 0.5 ? 1 : 0) }];
  const item = def.drop ?? itemIdForBlock(block);
  return item ? [{ item, count: 1 }] : [];
}

function itemIdForBlock(block: number): string | undefined {
  const map: Record<number, string> = {
    [Block.Dirt]: 'dirt', [Block.Sand]: 'sand', [Block.Log]: 'log', [Block.Planks]: 'planks',
    [Block.Cobble]: 'cobble', [Block.RedSand]: 'red_sand', [Block.RedRock]: 'red_rock', [Block.Snow]: 'snow',
    [Block.Ice]: 'ice', [Block.Glass]: 'glass', [Block.MetalPlate]: 'metal_plate', [Block.Lamp]: 'lamp',
    [Block.CraftingTable]: 'crafting_table', [Block.Workbench]: 'workbench', [Block.Torch]: 'torch', [Block.TechPanel]: 'tech_panel', [Block.LightStrip]: 'light_strip', [Block.Banner]: 'banner', [Block.FramedWindow]: 'framed_window', [Block.Basalt]: 'basalt', [Block.Stone]: 'stone', [Block.Grass]: 'grass',
    [Block.Leaves]: 'leaves',
  };
  return map[block];
}

export function tryBreak(world: World, a: ActorState, x: number, y: number, z: number): RuleResult {
  const id = world.getBlock(x, y, z);
  if (id <= 0) return { ok: false, reason: 'nothing to break' };
  if (!inReach(a, x, y, z)) return { ok: false, reason: 'out of reach' };
  const def = blockDef(id);
  if (!Number.isFinite(def.hardness) && a.mode !== 'creative') return { ok: false, reason: 'unbreakable' };
  if (id === Block.Bedrock && y === 0) return { ok: false, reason: 'unbreakable' };
  if (id === Block.Water || id === Block.Lava) return { ok: false, reason: 'cannot break liquid' };
  const drops = a.mode === 'survival' ? dropsFor(id, x, y, z) : [];
  world.setBlock(x, y, z, Block.Air);
  for (const d of drops) a.inventory.add(d.item, d.count);
  // Plants on top of a removed block pop off.
  const above = world.getBlock(x, y + 1, z);
  if (above > 0 && blockDef(above).plant) {
    world.setBlock(x, y + 1, z, Block.Air);
    if (a.mode === 'survival') for (const d of dropsFor(above, x, y + 1, z)) a.inventory.add(d.item, d.count);
  }
  return { ok: true, block: Block.Air, drops };
}

/**
 * Use the held item on a target. (x,y,z) is the *placement* cell (target + face normal);
 * (tx,ty,tz) is the clicked block, used for tools like the hoe.
 */
export function tryPlace(
  world: World, a: ActorState, item: string,
  x: number, y: number, z: number,
  target?: { x: number; y: number; z: number },
): RuleResult {
  const def = itemDef(item);
  if (!def) return { ok: false, reason: 'unknown item' };
  if (a.mode === 'survival' && a.inventory.count(item) < 1) return { ok: false, reason: 'not in inventory' };

  // Hoe: till grass/dirt into farmland.
  if (item === 'hoe' && target) {
    const t = world.getBlock(target.x, target.y, target.z);
    if (!inReach(a, target.x, target.y, target.z)) return { ok: false, reason: 'out of reach' };
    if ((t === Block.Grass || t === Block.Dirt) && world.getBlock(target.x, target.y + 1, target.z) === Block.Air) {
      world.setBlock(target.x, target.y, target.z, Block.Farmland);
      return { ok: true, block: Block.Farmland, drops: [] };
    }
    return { ok: false, reason: 'can only till grass or dirt' };
  }

  if (def.places === undefined) return { ok: false, reason: 'item cannot be placed' };
  if (!inReach(a, x, y, z)) return { ok: false, reason: 'out of reach' };
  const existing = world.getBlock(x, y, z);
  if (existing === -1) return { ok: false, reason: 'chunk not loaded' };
  if (existing !== Block.Air && existing !== Block.Water && existing !== Block.Lava) return { ok: false, reason: 'space occupied' };
  const placed = def.places;
  if (placed === Block.Torch) {
    if (!isSolid(world.getBlock(x, y - 1, z))) return { ok: false, reason: 'torches stand on solid ground' };
  } else if (blockDef(placed).plant) {
    if (world.getBlock(x, y - 1, z) !== Block.Farmland) return { ok: false, reason: 'seeds need farmland' };
  } else if (isSolid(placed) && aabbIntersectsBlock(a.feet.x, a.feet.y, a.feet.z, x, y, z)) {
    return { ok: false, reason: 'would trap player' };
  }
  // Must be attached to something (no floating blocks in mid-air with nothing adjacent).
  const neighbours = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const attached = neighbours.some(([dx, dy, dz]) => {
    const n = world.getBlock(x + dx, y + dy, z + dz);
    return n > 0 && n !== Block.Water && n !== Block.Lava;
  });
  if (!attached) return { ok: false, reason: 'nothing to attach to' };
  if (a.mode === 'survival') a.inventory.remove(item, 1);
  world.setBlock(x, y, z, placed);
  return { ok: true, block: placed, drops: [] };
}

/**
 * A worker droid harvests ripe wheat for its owner and replants it (using one of the seeds it just
 * collected). Returns true if anything was harvested. Shared by single-player and the server.
 */
export function droidHarvest(world: World, x: number, y: number, z: number, inv: Inventory): boolean {
  if (world.getBlock(x, y, z) !== Block.Wheat) return false;
  for (const d of dropsFor(Block.Wheat, x, y, z)) inv.add(d.item, d.count);
  if (inv.remove('seeds', 1)) world.setBlock(x, y, z, Block.WheatSprout);
  else world.setBlock(x, y, z, Block.Air);
  return true;
}

/** Crop growth: sprouts mature after `growMs` of play time. Returns positions that grew. */
export const CROP_GROW_MS = 90_000;
export function growCrops(world: World, crops: Record<string, number>, now: number): string[] {
  const grown: string[] = [];
  for (const [key, planted] of Object.entries(crops)) {
    const [x, y, z] = key.split(',').map(Number);
    const b = world.getBlock(x, y, z);
    if (b === -1) continue; // chunk not loaded; keep timer
    if (b !== Block.WheatSprout) { delete crops[key]; continue; }
    if (now - planted >= CROP_GROW_MS) {
      world.setBlock(x, y, z, Block.Wheat);
      delete crops[key];
      grown.push(key);
    }
  }
  return grown;
}
