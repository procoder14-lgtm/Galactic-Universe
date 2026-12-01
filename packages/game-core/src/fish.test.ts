import { describe, expect, it } from 'vitest';
import { Block } from '@galactic/shared';
import { CreatureSim, CREATURE_KINDS, CREATURE_SPEC } from './creatures.js';
import { World } from './world.js';

/** A flat stone world with a 20×20×5 pool of water dug into it (water y = 1..5, floor at y = 0). */
function poolWorld() {
  const w = new World(1, 'verdania');
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
    const c = w.ensureChunk(x, z);
    c.blocks.fill(0);
    for (let i = 0; i < 256 * 6; i++) c.blocks[i] = Block.Stone; // y = 0..5 solid
  }
  for (let x = -10; x < 10; x++) for (let z = -10; z < 10; z++) for (let y = 1; y <= 5; y++) w.setBlock(x, y, z, Block.Water);
  return w;
}
const seq = (s0 = 1) => { let s = s0; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
const inPool = (x: number, y: number, z: number) => x > -10 && x < 10 && z > -10 && z < 10 && y >= 0.9 && y < 6;

describe('fish', () => {
  it('new kinds are appended to the network order (old indices unchanged)', () => {
    expect(CREATURE_KINDS.slice(0, 16)).toEqual(['grazer', 'scuttler', 'stalker', 'warden', 'drone', 'brute', 'vulpin', 'rollo', 'tinker', 'sentry', 'trooper', 'juggernaut', 'sentinel', 'glider', 'medic', 'porter']);
    expect(CREATURE_KINDS.slice(16)).toEqual(['minnow', 'glowfin', 'snapper', 'hopper', 'shellback']);
  });

  it('a school stays in the water, swims about and darts away from a player', () => {
    const sim = new CreatureSim(poolWorld(), 'verdania', 0, seq(7));
    sim.natural = false;
    const school = [0, 1, 2, 3, 4].map((i) => sim.spawnAt('minnow', -2 + i * 0.6, 3, 0.5));
    const start = school.map((f) => ({ x: f.body.x, z: f.body.z }));
    for (let i = 0; i < 400; i++) sim.update(0.05, [{ id: 'p', x: 40, y: 7, z: 40, alive: true }], false, false);
    for (const f of school) expect(inPool(f.body.x, f.body.y, f.body.z)).toBe(true);
    expect(school.some((f, i) => Math.hypot(f.body.x - start[i].x, f.body.z - start[i].z) > 2)).toBe(true);
    // A swimmer right next to them: they flee.
    const f0 = school[0];
    sim.update(0.05, [{ id: 'p', x: f0.body.x + 1, y: f0.body.y - 1, z: f0.body.z, alive: true }], false, false);
    expect(school.filter((f) => f.ai === 'flee').length).toBeGreaterThan(1);
  });

  it('snappers bite players who swim, but not players on the shore', () => {
    const sim = new CreatureSim(poolWorld(), 'verdania', 0, seq(3));
    sim.natural = false;
    const s = sim.spawnAt('snapper', 0.5, 3, 0.5);
    let bites = 0;
    for (let i = 0; i < 100; i++) bites += sim.update(0.05, [{ id: 'p', x: 14.5, y: 6, z: 0.5, alive: true }], false, false).length; // on land
    expect(bites).toBe(0);
    // Now a swimmer a few blocks from it (inside its sensing range).
    const px = Math.max(-8, Math.min(8, s.body.x + 3)), pz = s.body.z;
    for (let i = 0; i < 100; i++) bites += sim.update(0.05, [{ id: 'p', x: px, y: 2, z: pz, alive: true }], false, false).filter((a) => a.creatureId === s.id).length;
    expect(bites).toBeGreaterThan(0);
  });

  it('a fish stranded on land weakens; fish only spawn in water', () => {
    const w = poolWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq(5));
    sim.natural = false;
    const f = sim.spawnAt('minnow', 14.5, 6.5, 0.5); // on the stone, out of water
    for (let i = 0; i < 80; i++) sim.update(0.05, [{ id: 'p', x: 20, y: 6, z: 20, alive: true }], false, false);
    expect(f.health).toBeLessThan(CREATURE_SPEC.minnow.health);
    const sim2 = new CreatureSim(w, 'verdania', 20, seq(9));
    for (let i = 0; i < 400; i++) sim2.update(0.05, [{ id: 'p', x: 0.5, y: 6, z: 0.5, alive: true }], false, false);
    const fish = sim2.list.filter((c) => CREATURE_SPEC[c.kind].role === 'swimmer');
    expect(fish.length).toBeGreaterThan(0);
    for (const c of fish) expect(w.getBlock(Math.floor(c.body.x), Math.floor(c.body.y + 0.15), Math.floor(c.body.z))).toBe(Block.Water);
  });
});
