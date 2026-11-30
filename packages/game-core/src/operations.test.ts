import { describe, expect, it } from 'vitest';
import { Block } from '@galactic/shared';
import {
  activateOperation, freeCaptive, garrison, opKill, opObjective, opReactorHit, opReward, planOperation, tickOperation, waveComposition,
} from './operations.js';
import { buildArena, buildBeacon, buildFortress, buildLab, buildReactor } from './structures.js';
import { World } from './world.js';

const rng = () => { let s = 3; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
const P0 = { x: 0, y: 40, z: 0 };

describe('operations', () => {
  it('plans sites 45–75 blocks away and gives scaled rewards', () => {
    const s = planOperation('assault', 2, P0, rng());
    const d = Math.hypot(s.site.x, s.site.z);
    expect(d).toBeGreaterThanOrEqual(44);
    expect(d).toBeLessThanOrEqual(76);
    expect(s.status).toBe('travel');
    expect(opReward('boss', 3, 0.9).items.some((i) => i.item === 'rift_shard')).toBe(true);
    expect(opReward('assault', 3, 0.9).credits).toBeGreaterThan(opReward('assault', 1, 0.9).credits);
    expect(opObjective(s).waypoint).toEqual(s.site);
  });

  it('assault: succeeds when the garrison is eliminated', () => {
    const s = planOperation('assault', 1, P0, rng());
    activateOperation(s);
    const g = garrison(s, rng());
    expect(g.length).toBe(s.target);
    s.alive = g.length;
    for (const k of g) opKill(s, k);
    tickOperation(s, 0.1, { player: s.site, alive: true }, rng());
    expect(s.status).toBe('success');
  });

  it('defence: waves spawn, reactor damage can fail it, clearing all waves wins', () => {
    const r = rng();
    const s = planOperation('defence', 1, P0, r);
    activateOperation(s);
    let spawned = 0;
    for (let i = 0; i < 2000 && s.status === 'active'; i++) {
      const o = tickOperation(s, 0.1, { player: s.site, alive: true }, r);
      if (o.spawnWave) { spawned++; s.alive = o.spawnWave.length; s.alive = 0; s.killed += o.spawnWave.length; }
    }
    expect(spawned).toBe(s.totalWaves);
    expect(s.status).toBe('success');
    const f = planOperation('defence', 1, P0, r);
    activateOperation(f);
    for (let i = 0; i < 60; i++) opReactorHit(f, 2);
    tickOperation(f, 0.1, { player: f.site, alive: true }, r);
    expect(f.status).toBe('failed');
  });

  it('survival: timer completes it; leaving the zone fails it', () => {
    const s = planOperation('survival', 1, P0, rng());
    activateOperation(s);
    let waves = 0;
    for (let i = 0; i < 1000 && s.status === 'active'; i++) if (tickOperation(s, 0.1, { player: s.site, alive: true }, rng()).spawnWave) waves++;
    expect(s.status).toBe('success');
    expect(waves).toBeGreaterThanOrEqual(4);
    const f = planOperation('survival', 1, P0, rng());
    activateOperation(f);
    tickOperation(f, 0.1, { player: { x: f.site.x + 100, y: 0, z: f.site.z }, alive: true }, rng());
    expect(f.status).toBe('failed');
  });

  it('rescue: free the captive, then reach extraction in time', () => {
    const s = planOperation('rescue', 2, P0, rng());
    activateOperation(s);
    freeCaptive(s);
    expect(s.status).toBe('extract');
    expect(opObjective(s).waypoint).toEqual(P0);
    tickOperation(s, 0.1, { player: P0, alive: true }, rng());
    expect(s.status).toBe('success');
  });

  it('exploration: three beacons; death fails any operation', () => {
    const s = planOperation('exploration', 1, P0, rng());
    expect(s.beacons.length).toBe(3);
    tickOperation(s, 0.1, { player: P0, alive: true }, rng());
    for (const b of s.beacons) tickOperation(s, 0.1, { player: b, alive: true }, rng());
    expect(s.status).toBe('success');
    const d = planOperation('boss', 1, P0, rng());
    activateOperation(d);
    tickOperation(d, 0.1, { player: d.site, alive: false }, rng());
    expect(d.status).toBe('failed');
  });

  it('waves escalate', () => {
    expect(waveComposition(6, 3, rng()).length).toBeGreaterThan(waveComposition(1, 1, rng()).length);
  });
});

describe('operation structures', () => {
  it('build fortress, lab, reactor, beacon and arena on generated terrain', () => {
    const w = new World(5, 'verdania');
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) w.ensureChunk(x, z);
    const f = buildFortress(w, 0, 0);
    expect(w.getBlock(7, f.center.y, 0)).toBe(Block.DarkAlloy);
    expect(w.getBlock(0, f.center.y + 1, 7)).toBe(Block.Air); // gate
    expect(f.spawns.length).toBeGreaterThan(4);
    const lab = buildLab(w, 20, 20);
    expect(w.getBlock(19, lab.captive.y, 17)).toBe(Block.Conduit);
    const r = buildReactor(w, -20, 20);
    expect(w.getBlock(-20, r.y, 20)).toBe(Block.Reactor);
    const b = buildBeacon(w, 25, -20);
    expect(w.getBlock(25, b.y + 2, -20)).toBe(Block.Beacon);
    const a = buildArena(w, -20, -20);
    expect(w.getBlock(-20, a.y - 1, -20)).toBe(Block.Basalt);
  });
});

import { TerrainGenerator } from './terrain.js';
describe('alien flora', () => {
  const count = (planet: 'umbra' | 'rubra' | 'glacius', ids: number[]) => {
    const g = new TerrainGenerator(11, planet);
    let n = 0;
    for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) for (const b of g.generate(cx, cz)) if (ids.includes(b)) n++;
    return n;
  };
  it('Umbra grows glowcaps, Rubra crystal spires, Glacius ice spikes', () => {
    expect(count('umbra', [Block.AlienCap])).toBeGreaterThan(20);
    expect(count('rubra', [Block.RedCrystal])).toBeGreaterThan(5);
    expect(count('glacius', [Block.Ice])).toBeGreaterThan(0);
  });
});

import { buildCitadel, buildResearchComplex } from './structures.js';
import { CreatureSim } from './creatures.js';
describe('massive structures, labs, sieges, boss intros', () => {
  const world = () => { const w = new World(8, 'verdania'); for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) w.ensureChunk(x, z); return w; };
  it('citadel: three tiers, ~45 tall, three power cores, enterable gate', () => {
    const w = world();
    const c = buildCitadel(w, 0, 0);
    expect(c.cores.length).toBe(3);
    for (const p of c.cores) expect(w.getBlock(p.x, p.y, p.z)).toBe(Block.PowerCore);
    let top = 0;
    for (let y = c.center.y; y < 96; y++) if (w.getBlock(0, y, 0) !== Block.Air) top = y;
    expect(top - c.center.y).toBeGreaterThan(35);
    expect(w.getBlock(0, c.center.y + 1, 20)).toBe(Block.Air); // gate
    expect(w.getBlock(-20, c.center.y + 1, 0)).toBe(Block.DarkAlloy);
  });
  it('research complex: corridor, doors, crates, holding cell with interior lights', () => {
    const w = world();
    const r = buildResearchComplex(w, 0, 0);
    expect(w.getBlock(-11, r.captive.y + 1, 0)).toBe(Block.Air); // west entrance
    expect(w.getBlock(0, r.captive.y + 1, 0)).toBe(Block.Air); // corridor is walkable
    expect(r.crates.every((c) => w.getBlock(c.x, c.y, c.z) === Block.SupplyCrate)).toBe(true);
    let lamps = 0;
    for (let x = -10; x <= 10; x++) for (let z = -7; z <= 7; z++) if (w.getBlock(x, r.captive.y + 5, z) === Block.Lamp) lamps++;
    expect(lamps).toBeGreaterThan(5);
  });
  it('siege: the op succeeds only when every core is destroyed', () => {
    const s = planOperation('assault', 3, P0, rng());
    activateOperation(s);
    s.cores = [{ x: 1, y: 1, z: 1, done: false }, { x: 2, y: 2, z: 2, done: false }];
    const broken = new Set<string>();
    const tick = () => tickOperation(s, 0.1, { player: P0, alive: true, coreDestroyed: (c) => broken.has(`${c.x}`) }, rng());
    tick(); expect(s.status).toBe('active');
    broken.add('1'); tick(); expect(s.status).toBe('active');
    expect(opObjective(s).waypoint).toMatchObject({ x: 2 });
    broken.add('2'); tick(); expect(s.status).toBe('success');
  });
  it('a boss in its intro stands still', () => {
    const w = world();
    const sim = new CreatureSim(w, 'verdania', 0, rng());
    const y = w.surfaceY(10, 0);
    const b = sim.spawnAt('warden', 10.5, y, 0.5);
    b.introT = 1; b.ai = 'chase';
    const x0 = b.body.x;
    for (let i = 0; i < 10; i++) sim.update(0.05, [{ id: 'p', x: 0.5, y, z: 0.5, alive: true }], true, false);
    expect(b.body.x).toBeCloseTo(x0, 1);
  });
});
