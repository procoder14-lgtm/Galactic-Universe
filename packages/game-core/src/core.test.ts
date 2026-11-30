import { describe, expect, it } from 'vitest';
import { Block, CHUNK_SIZE, RECIPES, WORLD_HEIGHT } from '@galactic/shared';
import {
  Inventory, World, buildPadded, craft, meshChunk, migrateSave, moveBody, raycastVoxels, tryBreak, tryPlace,
  fallDamage, growCrops, CROP_GROW_MS, SaveError, type ActorState,
} from './index.js';

const actorAt = (world: World, x: number, z: number, mode: 'survival' | 'creative' = 'survival'): ActorState => {
  const y = world.surfaceY(x, z);
  return { eye: { x: x + 0.5, y: y + 1.62, z: z + 0.5 }, feet: { x: x + 0.5, y, z: z + 0.5 }, mode, inventory: new Inventory() };
};

describe('terrain', () => {
  it('is deterministic for a seed', () => {
    const a = new World(1234, 'verdania').ensureChunk(3, -2).blocks;
    const b = new World(1234, 'verdania').ensureChunk(3, -2).blocks;
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const c = new World(999, 'verdania').ensureChunk(3, -2).blocks;
    expect(Buffer.from(a).equals(Buffer.from(c))).toBe(false);
  });
  it('has bedrock floor and air at the top on every planet', () => {
    for (const p of ['verdania', 'rubra', 'glacius', 'umbra'] as const) {
      const w = new World(42, p);
      w.ensureChunk(0, 0);
      expect(w.getBlock(5, 0, 5)).toBe(Block.Bedrock);
      expect(w.getBlock(5, WORLD_HEIGHT - 1, 5)).toBe(Block.Air);
    }
  });
});

describe('world edits', () => {
  it('records edits and re-applies them when a chunk reloads', () => {
    const w = new World(7, 'verdania');
    w.ensureChunk(0, 0);
    w.setBlock(3, 70, 3, Block.Glass);
    const saved = w.exportEdits();
    const w2 = new World(7, 'verdania');
    w2.importEdits(saved);
    w2.ensureChunk(0, 0);
    expect(w2.getBlock(3, 70, 3)).toBe(Block.Glass);
  });
  it('handles negative coordinates', () => {
    const w = new World(7, 'verdania');
    w.ensureChunk(-1, -1);
    w.setBlock(-1, 60, -16, Block.Lamp);
    expect(w.getBlock(-1, 60, -16)).toBe(Block.Lamp);
    expect(w.getChunk(-1, -1)!.get(15, 60, 0)).toBe(Block.Lamp);
  });
});

describe('greedy mesher', () => {
  it('merges a flat floor into very few quads', () => {
    const blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT);
    for (let i = 0; i < CHUNK_SIZE * CHUNK_SIZE; i++) blocks[i] = Block.Stone; // y = 0 layer
    const padded = buildPadded((cx, cz) => (cx === 0 && cz === 0 ? blocks : undefined), 0, 0);
    const mesh = meshChunk(padded);
    const quads = mesh.opaque.indices.length / 6;
    // top face = 1 quad, 4 sides = 4 quads (neighbours missing = air); bottom hidden by bedrock padding.
    expect(quads).toBe(5);
  });
  it('produces geometry for generated terrain', () => {
    const w = new World(5, 'verdania');
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.ensureChunk(x, z);
    const padded = buildPadded((cx, cz) => w.getChunk(cx, cz)?.blocks, 0, 0);
    const m = meshChunk(padded);
    expect(m.opaque.positions.length).toBeGreaterThan(0);
    expect(m.opaque.positions.length / 3).toBe(m.opaque.colors.length / 3);
  });
});

describe('physics', () => {
  it('lands on the ground and stops falling', () => {
    const solid = (_x: number, y: number) => y < 10;
    const b = { x: 0.5, y: 15, z: 0.5, vx: 0, vy: 0, vz: 0, onGround: false };
    for (let i = 0; i < 120; i++) { b.vy -= 26 / 60; moveBody(b, 1 / 60, solid); }
    expect(b.y).toBeCloseTo(10, 3);
    expect(b.onGround).toBe(true);
  });
  it('does not tunnel through walls at low frame rates', () => {
    const solid = (x: number, y: number) => y < 0 || x === 5;
    const b = { x: 0.5, y: 0, z: 0.5, vx: 50, vy: 0, vz: 0, onGround: true };
    moveBody(b, 0.5, solid);
    expect(b.x).toBeLessThan(5);
  });
  it('computes fall damage only for big falls', () => {
    expect(fallDamage(-8)).toBe(0);
    expect(fallDamage(-25)).toBeGreaterThan(0);
  });
});

describe('raycast', () => {
  it('hits the first solid block with the correct face', () => {
    const get = (x: number, y: number, z: number) => (x === 3 && y === 0 && z === 0 ? Block.Stone : Block.Air);
    const hit = raycastVoxels(0.5, 0.5, 0.5, 1, 0, 0, 10, get, (id) => id !== Block.Air);
    expect(hit).toMatchObject({ x: 3, y: 0, z: 0, nx: -1, ny: 0, nz: 0 });
  });
});

describe('inventory and crafting', () => {
  it('stacks, removes, and refuses over-removal', () => {
    const inv = new Inventory();
    expect(inv.add('dirt', 100)).toBe(0);
    expect(inv.count('dirt')).toBe(100);
    expect(inv.slots[0]!.count).toBe(64);
    expect(inv.remove('dirt', 101)).toBe(false);
    expect(inv.remove('dirt', 40)).toBe(true);
    expect(inv.count('dirt')).toBe(60);
  });
  it('crafts planks from logs and requires a station for advanced recipes', () => {
    const inv = new Inventory();
    inv.add('log', 1);
    expect(craft(inv, RECIPES.find((r) => r.id === 'planks')!, false)).toBe(true);
    expect(inv.count('planks')).toBe(4);
    inv.add('iron_ore', 1); inv.add('coal', 1);
    const ingot = RECIPES.find((r) => r.id === 'iron_ingot')!;
    expect(craft(inv, ingot, false)).toBe(false);
    expect(craft(inv, ingot, true)).toBe(true);
    expect(inv.count('iron_ingot')).toBe(1);
  });
});

describe('shared rules', () => {
  it('break adds drops in survival; place consumes items', () => {
    const w = new World(11, 'verdania');
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.ensureChunk(x, z);
    const a = actorAt(w, 4, 4);
    const y = w.surfaceY(6, 4) - 1;
    const before = w.getBlock(6, y, 4);
    const r = tryBreak(w, a, 6, y, 4);
    expect(r.ok).toBe(true);
    expect(w.getBlock(6, y, 4)).toBe(Block.Air);
    expect(before === Block.Leaves || a.inventory.slots.some(Boolean)).toBe(true);

    a.inventory.add('planks', 1);
    const p = tryPlace(w, a, 'planks', 6, y, 4);
    expect(p.ok).toBe(true);
    expect(a.inventory.count('planks')).toBe(0);
    expect(tryPlace(w, a, 'planks', 6, y + 1, 4)).toMatchObject({ ok: false, reason: 'not in inventory' });
  });
  it('rejects out-of-reach edits and placing inside the player', () => {
    const w = new World(11, 'verdania');
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.ensureChunk(x, z);
    const a = actorAt(w, 4, 4, 'creative');
    expect(tryBreak(w, a, 4 + 15, 40, 4).ok).toBe(false);
    const fy = Math.floor(a.feet.y);
    expect(tryPlace(w, a, 'stone', 4, fy, 4)).toMatchObject({ ok: false, reason: 'would trap player' });
  });
  it('farming: till, plant, grow', () => {
    const w = new World(11, 'verdania');
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.ensureChunk(x, z);
    const a = actorAt(w, 4, 4);
    const ty = w.surfaceY(6, 4) - 1;
    w.setBlock(6, ty, 4, Block.Grass);
    w.setBlock(6, ty + 1, 4, Block.Air);
    a.inventory.add('hoe', 1); a.inventory.add('seeds', 1);
    expect(tryPlace(w, a, 'hoe', 6, ty + 1, 4, { x: 6, y: ty, z: 4 }).ok).toBe(true);
    expect(tryPlace(w, a, 'seeds', 6, ty + 1, 4).ok).toBe(true);
    const crops = { [`6,${ty + 1},4`]: 0 };
    growCrops(w, crops, CROP_GROW_MS + 1);
    expect(w.getBlock(6, ty + 1, 4)).toBe(Block.Wheat);
  });
});

describe('save migration', () => {
  it('upgrades v1 saves without losing edits or inventory', () => {
    const v1 = {
      version: 1, id: 'w1', name: 'Old', seed: 5, createdAt: 1, updatedAt: 2,
      player: { pos: [1, 50, 2], yaw: 0, pitch: 0, inventory: [{ item: 'dirt', count: 3 }] },
      edits: { '0,0': [[10, 3], [20, 0]] },
    };
    const s = migrateSave(v1);
    expect(s.version).toBe(4);
    expect(s.missions.credits).toBe(0);
    expect(s.outpostBuilt).toBe(true);
    expect(s.edits['0,0']).toEqual([10, 3, 20, 0]);
    expect(s.player.inventory[0]).toEqual({ item: 'dirt', count: 3 });
    expect(s.planet).toBe('verdania');
    expect(v1.version).toBe(1); // input not mutated
  });
  it('refuses saves from the future and junk', () => {
    expect(() => migrateSave({ version: 99 })).toThrow(SaveError);
    expect(() => migrateSave('nope')).toThrow(SaveError);
  });
});

describe('v0.6: shaped crafting, taming, companions, pellets', async () => {
  const { RECIPES, matchGrid, Block: B } = await import('@galactic/shared');
  const { CreatureSim, pelletDirs, canCraft, Inventory: Inv, World: W } = await import('./index.js');

  it('derives recipe inputs from patterns and matches the grid (including mirrored shapes)', () => {
    const pick = RECIPES.find((r) => r.id === 'stone_pick')!;
    expect(pick.inputs).toEqual({ cobble: 3, stick: 2 });
    expect(pick.bench).toBe(true);
    const grid = [['cobble', 'cobble', 'cobble'], [null, 'stick', null], [null, 'stick', null]];
    expect(matchGrid(grid)?.id).toBe('stone_pick');
    // Shifted inside the grid still matches.
    expect(matchGrid([[null, 'log', null], [null, null, null], [null, null, null]])?.id).toBe('planks');
    // Katana mirrored.
    expect(matchGrid([['iron_ingot', null, null], [null, 'iron_ingot', null], [null, null, 'stick']])?.id).toBe('katana');
    expect(matchGrid([['dirt']])).toBeNull();
  });

  it('every shaped recipe pattern is consistent and unambiguous', () => {
    for (const r of RECIPES) {
      if (!r.pattern) continue;
      for (const row of r.pattern) for (const ch of row) if (ch !== ' ') expect(r.key![ch], `${r.id} key ${ch}`).toBeTruthy();
      const grid = [0, 1, 2].map((y) => [0, 1, 2].map((x) => { const ch = r.pattern![y]?.[x]; return ch && ch !== ' ' ? r.key![ch] : null; }));
      expect(matchGrid(grid)?.id, r.id).toBe(r.id);
    }
  });

  it('crafting tables gate 3×3 recipes; a fabricator counts as a table', () => {
    const inv = new Inv(36);
    inv.add('cobble', 3); inv.add('stick', 2);
    const pick = RECIPES.find((r) => r.id === 'stone_pick')!;
    expect(canCraft(inv, pick, { station: false, bench: false })).toBe(false);
    expect(canCraft(inv, pick, { station: false, bench: true })).toBe(true);
    expect(canCraft(inv, pick, true)).toBe(true);
  });

  it('pellet spread is deterministic and normalised', () => {
    const a = pelletDirs({ x: 0, y: 0, z: -2 }, 6);
    expect(a).toHaveLength(6);
    expect(a[0]).toEqual({ x: 0, y: 0, z: -1 });
    for (const d of a) expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 6);
    expect(pelletDirs({ x: 0, y: 0, z: -2 }, 6)).toEqual(a);
  });

  it('taming: the third treat always works, companions follow and are never shot', () => {
    const world = new W(1, 'verdania');
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) world.ensureChunk(x, z);
    const sim = new CreatureSim(world, 'verdania', 0, () => 0.99);
    const y = world.surfaceY(4, 4);
    const v = sim.spawnAt('vulpin', 4.5, y + 0.05, 4.5);
    expect(sim.tame(v, 'me', 'wheat')).toBeNull();
    expect(sim.tame(v, 'me', 'raw_meat')).toBe('progress');
    expect(sim.tame(v, 'me', 'raw_meat')).toBe('progress');
    expect(sim.tame(v, 'me', 'raw_meat')).toBe('tamed');
    expect(v.owner).toBe('me');
    expect(sim.raycast(4.5, y + 0.4, 0, 0, 0, 1, 20)).toBeNull();
    // Far away owner: the companion catches up.
    sim.update(0.1, [{ id: 'me', x: 40, y: y + 1, z: 4, alive: true }], false, true);
    expect(Math.hypot(v.body.x - 40, v.body.z - 4)).toBeLessThan(3);
    // A droid repairs its owner.
    const t = sim.spawnCompanion('tinker', 'me', 40, y + 1, 5);
    t.timer = 0;
    sim.update(0.1, [{ id: 'me', x: 40, y: y + 1, z: 4, alive: true }], false, true);
    expect(sim.events.some((e) => e.type === 'heal')).toBe(true);
    expect(B.Workbench).toBe(41);
  });
});

describe('v0.7: natural structures', async () => {
  const { Block: B, CHUNK_SIZE: CS } = await import('@galactic/shared');
  const { TerrainGenerator, regionStructure, chestLoot } = await import('./index.js');

  it('each planet places a mix of structures deterministically, with loot chests', () => {
    for (const planet of ['verdania', 'rubra', 'umbra', 'glacius'] as const) {
      const gen = new TerrainGenerator(777, planet);
      const h = (x: number, z: number) => gen.heightAt(x, z);
      const kinds = new Set<string>();
      let site = null as ReturnType<typeof regionStructure>;
      for (let rx = -6; rx <= 6; rx++) for (let rz = -6; rz <= 6; rz++) {
        const st = regionStructure(777, planet, rx, rz, h);
        if (st) { kinds.add(st.kind); if (!site && st.kind !== 'dungeon') site = st; }
      }
      expect(kinds.size, planet).toBeGreaterThanOrEqual(3);
      expect(regionStructure(777, planet, 2, 3, h)).toEqual(regionStructure(777, planet, 2, 3, h));
      // The chunk under the site contains built blocks (chest or walls).
      const cx = Math.floor(site!.x / CS), cz = Math.floor(site!.z / CS);
      let built = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const blocks = gen.generate(cx + dx, cz + dz);
        for (const b of blocks) if (b === B.Chest || b === B.Planks || b === B.MetalPlate || b === B.Torch || b === B.Cobble || b === B.RedRock && planet === 'rubra' || b === B.Basalt && planet === 'umbra') built++;
      }
      expect(built, `${planet} ${site!.kind}`).toBeGreaterThan(5);
    }
    // Spawn stays clear.
    const gen = new TerrainGenerator(777, 'verdania');
    expect(regionStructure(777, 'verdania', 0, 0, (x, z) => gen.heightAt(x, z))).toBeNull();
  });

  it('chests give stable loot', () => {
    const a = chestLoot(10, 40, -3);
    expect(a.length).toBeGreaterThanOrEqual(4);
    expect(chestLoot(10, 40, -3)).toEqual(a);
  });
});
