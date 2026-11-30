import { Block } from '@galactic/shared';
import type { World } from './world.js';

/**
 * Stamps the starter outpost (landing pad, Fabricator, lamps, beacon) into the world as normal edits,
 * so it is saved/synced like any player building. Returns where the NPC stands.
 * Chunks around (cx, cz) must be loaded.
 */
export function buildOutpost(world: World, cx: number, cz: number): { x: number; y: number; z: number } {
  // Platform height: the highest ground under the pad, so it never floats over a hole badly.
  let top = 0;
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) top = Math.max(top, world.surfaceY(cx + dx, cz + dz));
  const y = Math.max(top, 2);
  for (let dz = -4; dz <= 4; dz++)
    for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, z = cz + dz;
      // Fill supports down to the ground and clear headroom above the pad.
      for (let fy = y - 1; fy >= 1 && world.getBlock(x, fy, z) !== -1 && (world.getBlock(x, fy, z) === Block.Air || world.getBlock(x, fy, z) === Block.Water); fy--) {
        world.setBlock(x, fy, z, Math.abs(dx) === 4 || Math.abs(dz) === 4 ? Block.MetalPlate : Block.Cobble);
      }
      world.setBlock(x, y - 1, z, (dx + dz) % 2 === 0 ? Block.MetalPlate : Block.Basalt);
      for (let hy = y; hy < y + 5; hy++) if (world.getBlock(x, hy, z) !== Block.Air) world.setBlock(x, hy, z, Block.Air);
    }
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
    world.setBlock(cx + dx, y, cz + dz, Block.MetalPlate);
    world.setBlock(cx + dx, y + 1, cz + dz, Block.Lamp);
  }
  world.setBlock(cx + 2, y, cz - 2, Block.CraftingTable);
  // Beacon mast (visible from afar).
  for (let hy = 0; hy < 4; hy++) world.setBlock(cx - 3, y + hy, cz + 3, hy === 3 ? Block.Lamp : Block.MetalPlate);
  return { x: cx + 0.5, y, z: cz + 0.5 };
}
