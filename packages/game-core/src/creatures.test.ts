import { describe, expect, it } from 'vitest';
import { Block } from '@galactic/shared';
import { CreatureSim } from './creatures.js';
import { World } from './world.js';

function flatWorld() {
  const w = new World(1, 'verdania');
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
    const c = w.ensureChunk(x, z);
    c.blocks.fill(0);
    for (let i = 0; i < 256; i++) c.blocks[i] = Block.Stone; // y = 0 floor
  }
  return w;
}
const seq = () => { let s = 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

describe('creature AI', () => {
  it('hostiles chase a visible player at night and attack in range', () => {
    const w = flatWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    const c = sim.spawnAt('scuttler', 10.5, 1, 0.5);
    const player = { id: 'p', x: 0.5, y: 1, z: 0.5, alive: true };
    let attacks = 0;
    for (let i = 0; i < 120; i++) attacks += sim.update(0.05, [player], true, false).length;
    expect(c.body.x).toBeLessThan(3);
    expect(attacks).toBeGreaterThan(0);
  });

  it('a wall blocks line of sight: no chase', () => {
    const w = flatWorld();
    for (let y = 1; y < 6; y++) for (let z = -8; z <= 8; z++) w.setBlock(5, y, z, Block.Stone);
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    const c = sim.spawnAt('scuttler', 10.5, 1, 0.5);
    sim.update(0.05, [{ id: 'p', x: 0.5, y: 1, z: 0.5, alive: true }], true, false);
    expect(c.ai).not.toBe('chase');
  });

  it('spotting a player alerts the pack', () => {
    const w = flatWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    const a = sim.spawnAt('stalker', 12.5, 1, 0.5);
    const b = sim.spawnAt('stalker', 14.5, 1, 8.5);
    for (let y = 1; y < 6; y++) for (let x = 10; x <= 18; x++) w.setBlock(x, y, 5, Block.Stone); // b can't see
    sim.update(0.05, [{ id: 'p', x: 0.5, y: 1, z: 0.5, alive: true }], true, false);
    expect(a.ai).toBe('chase');
    expect(b.ai).toBe('chase');
  });

  it('badly hurt hostiles retreat; grazers flee when hit', () => {
    const w = flatWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    const s = sim.spawnAt('scuttler', 3.5, 1, 0.5);
    sim.damage(s, 8, 0.5, 0.5);
    sim.update(0.05, [{ id: 'p', x: 0.5, y: 1, z: 0.5, alive: true }], true, false);
    expect(s.ai).toBe('retreat');
    const g = sim.spawnAt('grazer', 3.5, 1, 3.5);
    sim.damage(g, 1, 0.5, 0.5);
    sim.update(0.05, [{ id: 'p', x: 0.5, y: 1, z: 0.5, alive: true }], false, false);
    expect(g.ai).toBe('flee');
  });

  it('peaceful (creative) removes hostiles; raycast hits creature boxes', () => {
    const w = flatWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    sim.spawnAt('scuttler', 5.5, 1, 0.5);
    const g = sim.spawnAt('grazer', 0.5, 1, -4.5);
    expect(sim.raycast(0.5, 1.6, 0.5, 0, -0.05, -1, 10)?.creature).toBe(g);
    sim.update(0.05, [{ id: 'p', x: 0.5, y: 1, z: 0.5, alive: true }], true, true);
    expect(sim.list.map((c) => c.kind)).toEqual(['grazer']);
  });
});
