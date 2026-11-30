import { Block } from '@galactic/shared';
import type { World } from './world.js';

/**
 * Operation sites stamped into the world as ordinary edits (saved/synced like player builds).
 * All builders require the chunks around the site to be loaded and return useful points.
 */
type P = { x: number; y: number; z: number };

/** Highest ground in a square footprint (so structures never float over a hole). */
export function footprintTop(world: World, cx: number, cz: number, r: number): number {
  let top = 1;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) top = Math.max(top, world.surfaceY(cx + dx, cz + dz));
  return top;
}

/** Flat pad at height y (fills supports, clears headroom). */
function pad(world: World, cx: number, cz: number, r: number, y: number, floor: number, round = false) {
  for (let dz = -r; dz <= r; dz++)
    for (let dx = -r; dx <= r; dx++) {
      if (round && dx * dx + dz * dz > r * r) continue;
      const x = cx + dx, z = cz + dz;
      for (let fy = y - 1; fy >= 1; fy--) {
        const b = world.getBlock(x, fy, z);
        if (b !== Block.Air && b !== Block.Water && b !== Block.Leaves) break;
        world.setBlock(x, fy, z, Block.Cobble);
      }
      world.setBlock(x, y - 1, z, floor);
      for (let hy = y; hy < y + 8; hy++) if (world.getBlock(x, hy, z) > 0) world.setBlock(x, hy, z, Block.Air);
    }
}

/** Enemy fortress: dark-alloy walls with glowing conduits, corner towers and a gate. */
export function buildFortress(world: World, cx: number, cz: number): { center: P; spawns: P[] } {
  const R = 7, y = footprintTop(world, cx, cz, R);
  pad(world, cx, cz, R + 1, y, Block.DarkAlloy);
  for (let dz = -R; dz <= R; dz++)
    for (let dx = -R; dx <= R; dx++) {
      const edge = Math.abs(dx) === R || Math.abs(dz) === R;
      if (!edge) continue;
      const gate = dz === R && Math.abs(dx) <= 1;
      for (let h = 0; h < 5; h++) {
        if (gate && h < 3) continue;
        world.setBlock(cx + dx, y + h, cz + dz, h === 2 && (dx + dz) % 3 === 0 ? Block.Conduit : Block.DarkAlloy);
      }
    }
  for (const [tx, tz] of [[-R, -R], [R, -R], [-R, R], [R, R]]) {
    for (let h = 5; h < 9; h++) world.setBlock(cx + tx, y + h, cz + tz, h === 8 ? Block.Conduit : Block.DarkAlloy);
  }
  // Central command pylon.
  for (let h = 0; h < 6; h++) world.setBlock(cx, y + h, cz, h % 2 ? Block.Conduit : Block.DarkAlloy);
  const spawns: P[] = [];
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [0, -5], [-5, 0], [5, 0], [2, 3]]) spawns.push({ x: cx + dx + 0.5, y, z: cz + dz + 0.5 });
  return { center: { x: cx + 0.5, y, z: cz + 0.5 }, spawns };
}

/** Research lab with a holding cell (rescue operations). */
export function buildLab(world: World, cx: number, cz: number): { captive: P; spawns: P[] } {
  const R = 5, y = footprintTop(world, cx, cz, R);
  pad(world, cx, cz, R + 1, y, Block.LabTile);
  for (let dz = -R; dz <= R; dz++)
    for (let dx = -R; dx <= R; dx++) {
      const edge = Math.abs(dx) === R || Math.abs(dz) === R;
      const door = dz === R && dx === 0;
      for (let h = 0; h < 4; h++) {
        if (edge && !(door && h < 2)) world.setBlock(cx + dx, y + h, cz + dz, h === 1 && Math.abs(dx) !== R ? Block.Glass : h === 1 && Math.abs(dz) !== R ? Block.Glass : Block.LabTile);
        if (h === 3 && !edge) world.setBlock(cx + dx, y + 4, cz + dz, (dx + dz) % 4 === 0 ? Block.Lamp : Block.LabTile);
      }
    }
  // Holding cell: conduit bars around the captive.
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [-1, 0], [1, 0]]) for (let h = 0; h < 2; h++) world.setBlock(cx + dx, y + h, cz + dz - 2, Block.Conduit);
  return { captive: { x: cx + 0.5, y, z: cz - 2 + 0.5 }, spawns: [{ x: cx + 3.5, y, z: cz + 3.5 }, { x: cx - 3.5, y, z: cz + 2.5 }, { x: cx + 0.5, y, z: cz + 7.5 }] };
}

/** Reactor core on a pedestal (defence operations). */
export function buildReactor(world: World, cx: number, cz: number): P {
  const y = footprintTop(world, cx, cz, 4);
  pad(world, cx, cz, 4, y, Block.MetalPlate, true);
  for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) world.setBlock(cx + dx, y, cz + dz, Block.Conduit);
  world.setBlock(cx, y, cz, Block.MetalPlate);
  world.setBlock(cx, y + 1, cz, Block.Reactor);
  world.setBlock(cx, y + 2, cz, Block.Glass);
  return { x: cx + 0.5, y: y + 1, z: cz + 0.5 };
}

/** Survey beacon pillar (exploration). */
export function buildBeacon(world: World, x: number, z: number): P {
  const y = world.surfaceY(x, z);
  for (let h = 0; h < 3; h++) world.setBlock(x, y + h, z, h === 2 ? Block.Beacon : Block.MetalPlate);
  return { x: x + 0.5, y, z: z + 0.5 };
}

/** Boss arena: flattened ring of basalt with ember-crystal pylons. */
export function buildArena(world: World, cx: number, cz: number): P {
  const R = 11, y = footprintTop(world, cx, cz, 6);
  pad(world, cx, cz, R, y, Block.Basalt, true);
  for (let a = 0; a < 8; a++) {
    const x = cx + Math.round(Math.cos((a / 8) * Math.PI * 2) * (R - 1)), z = cz + Math.round(Math.sin((a / 8) * Math.PI * 2) * (R - 1));
    for (let h = 0; h < 4; h++) world.setBlock(x, y + h, z, h === 3 ? Block.RedCrystal : Block.Basalt);
  }
  return { x: cx + 0.5, y, z: cz + 0.5 };
}
