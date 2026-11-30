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
