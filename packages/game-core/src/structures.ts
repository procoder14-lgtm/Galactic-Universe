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

/**
 * Massive enemy citadel (elite assault / siege): three stepped tiers of dark alloy with glowing conduit bands,
 * ramps between tiers, a central spire, and a power core on each tier. Footprint 41×41, ~45 blocks tall.
 */
export function buildCitadel(world: World, cx: number, cz: number): { center: P; spawns: P[]; cores: P[] } {
  const base = footprintTop(world, cx, cz, 10);
  pad(world, cx, cz, 22, base, Block.DarkAlloy);
  const tiers = [{ r: 20, h: 8 }, { r: 13, h: 8 }, { r: 7, h: 9 }];
  let y0 = base;
  const cores: P[] = [];
  tiers.forEach((t, i) => {
    for (let dz = -t.r; dz <= t.r; dz++)
      for (let dx = -t.r; dx <= t.r; dx++) {
        const edge = Math.abs(dx) === t.r || Math.abs(dz) === t.r;
        const x = cx + dx, z = cz + dz;
        for (let h = 0; h < t.h; h++) {
          if (edge) {
            // Gate on the south side of the first tier; slit windows higher up.
            if (i === 0 && dz === t.r && Math.abs(dx) <= 2 && h < 5) continue;
            if (h === t.h - 3 && (dx + dz) % 4 === 0) { world.setBlock(x, y0 + h, z, Block.Conduit); continue; }
            world.setBlock(x, y0 + h, z, Block.DarkAlloy);
          } else if (h === t.h - 1) world.setBlock(x, y0 + h, z, Block.DarkAlloy); // roof = next floor
          else if (world.getBlock(x, y0 + h, z) > 0) world.setBlock(x, y0 + h, z, Block.Air); // hollow interior
        }
        // Battlements around each roof.
        if (edge && (dx + dz) % 2 === 0) world.setBlock(x, y0 + t.h, z, Block.DarkAlloy);
      }
    // Interior pillars with conduit lights.
    for (const [px, pz] of [[-t.r + 3, -t.r + 3], [t.r - 3, -t.r + 3], [-t.r + 3, t.r - 3], [t.r - 3, t.r - 3]])
      for (let h = 0; h < t.h - 1; h++) world.setBlock(cx + px, y0 + h, cz + pz, h === 3 ? Block.Lamp : Block.DarkAlloy);
    // Ramp from this roof up the outside of the next tier (east side).
    if (i < tiers.length - 1) {
      const next = tiers[i + 1];
      for (let k = 0; k < t.h; k++) {
        const rx = cx + next.r + 1 + Math.max(0, 5 - k), rzBase = cz - 2;
        for (let w = 0; w < 3; w++) world.setBlock(rx, y0 + t.h + k - 1, rzBase + w, Block.MetalPlate);
      }
      // Doorway into the next tier from the ramp top.
      for (let h = 0; h < 3; h++) for (let w = 0; w < 3; w++) world.setBlock(cx + next.r, y0 + t.h + h, cz - 2 + w, Block.Air);
    }
    // Power core on a pedestal in an alcove of each tier.
    const corePos = { x: cx + (i === 1 ? -t.r + 2 : 0), y: y0 + 1, z: cz + (i === 0 ? -t.r + 3 : i === 2 ? 0 : 0) };
    world.setBlock(corePos.x, y0, corePos.z, Block.MetalPlate);
    world.setBlock(corePos.x, corePos.y, corePos.z, Block.PowerCore);
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) world.setBlock(corePos.x + ax, y0, corePos.z + az, Block.Conduit);
    cores.push({ x: corePos.x, y: corePos.y, z: corePos.z });
    y0 += t.h - 1;
  });
  // Spire.
  for (let h = 0; h < 14; h++) {
    const r = h < 6 ? 2 : h < 11 ? 1 : 0;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.abs(dx) === r || Math.abs(dz) === r) world.setBlock(cx + dx, y0 + 1 + h, cz + dz, h % 3 === 2 ? Block.Conduit : Block.DarkAlloy);
  }
  world.setBlock(cx, y0 + 15, cz, Block.PowerCore);
  const spawns: P[] = [];
  for (let a = 0; a < 10; a++) spawns.push({ x: cx + Math.round(Math.cos(a) * 16) + 0.5, y: base, z: cz + Math.round(Math.sin(a) * 16) + 0.5 });
  return { center: { x: cx + 0.5, y: base, z: cz + 0.5 }, spawns, cores };
}

/**
 * Walk-in research complex (rescue operations / exploration): a 23×17 building with a central corridor,
 * four lit rooms (lab benches, server racks, supply room with crates, holding cell), glass windows and doors.
 */
export function buildResearchComplex(world: World, cx: number, cz: number): { captive: P; spawns: P[]; crates: P[] } {
  const RX = 11, RZ = 8, y = footprintTop(world, cx, cz, 9);
  pad(world, cx, cz, Math.max(RX, RZ) + 2, y, Block.LabTile);
  const H = 5;
  for (let dz = -RZ; dz <= RZ; dz++)
    for (let dx = -RX; dx <= RX; dx++) {
      const x = cx + dx, z = cz + dz;
      const outer = Math.abs(dx) === RX || Math.abs(dz) === RZ;
      const corridorWall = (dz === -2 || dz === 2) && Math.abs(dx) < RX;
      const roomWall = dx === 0 && Math.abs(dz) > 2 && Math.abs(dz) < RZ;
      for (let h = 0; h < H; h++) {
        let id = 0;
        if (outer) id = h === 2 && Math.abs(dx) % 3 === 1 && Math.abs(dz) !== RZ ? Block.Glass : h === 2 && Math.abs(dz) === RZ && Math.abs(dx) % 4 === 1 ? Block.Glass : Block.LabTile;
        else if (corridorWall || roomWall) id = h === 3 ? Block.Glass : Block.LabTile;
        world.setBlock(x, y + h, z, id);
      }
      world.setBlock(x, y + H, z, (dx * 7 + dz * 3) % 9 === 0 && !outer ? Block.Lamp : Block.LabTile); // roof with lights
    }
  // Doors: main entrances at both ends of the corridor, and one door into each room.
  for (let h = 0; h < 3; h++) {
    for (const w of [-1, 0, 1]) { world.setBlock(cx - RX, y + h, cz + w, 0); world.setBlock(cx + RX, y + h, cz + w, 0); }
    for (const dx of [-5, 5]) { world.setBlock(cx + dx, y + h, cz - 2, 0); world.setBlock(cx + dx, y + h, cz + 2, 0); }
  }
  // Corridor lighting strip.
  for (let dx = -RX + 2; dx <= RX - 2; dx += 3) world.setBlock(cx + dx, y + H, cz, Block.Lamp);
  // Room NW: lab benches. Room NE: server racks (conduits). Room SW: supply crates. Room SE: holding cell.
  for (let dx = -9; dx <= -2; dx += 2) { world.setBlock(cx + dx, y, cz - 5, Block.CraftingTable); world.setBlock(cx + dx, y, cz - 6, Block.LabTile); }
  for (let dx = 3; dx <= 9; dx += 2) for (let h = 0; h < 3; h++) world.setBlock(cx + dx, y + h, cz - 6, h === 1 ? Block.Conduit : Block.DarkAlloy);
  const crates: P[] = [];
  for (const [dx, dz] of [[-9, 4], [-8, 6], [-6, 6], [-3, 5], [-9, 6]]) { world.setBlock(cx + dx, y, cz + dz, Block.SupplyCrate); crates.push({ x: cx + dx, y, z: cz + dz }); }
  const cell = { x: cx + 6, z: cz + 5 };
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [-1, 0], [1, 0]]) for (let h = 0; h < 2; h++) world.setBlock(cell.x + dx, y + h, cell.z + dz, Block.Conduit);
  return {
    captive: { x: cell.x + 0.5, y, z: cell.z + 0.5 },
    spawns: [{ x: cx - 8.5, y, z: cz + 0.5 }, { x: cx + 8.5, y, z: cz + 0.5 }, { x: cx + 0.5, y, z: cz + 0.5 }, { x: cx - 14.5, y, z: cz + 0.5 }],
    crates,
  };
}
