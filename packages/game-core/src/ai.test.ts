import { describe, expect, it } from 'vitest';
import { Block } from '@galactic/shared';
import { CreatureSim, creatureToNet, CREATURE_KINDS, CREATURE_SPEC } from './creatures.js';
import { findPath } from './pathfinding.js';
import { regionStructure } from './worldgen-structures.js';
import { World } from './world.js';

function flatWorld() {
  const w = new World(1, 'verdania');
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
    const c = w.ensureChunk(x, z);
    c.blocks.fill(0);
    for (let i = 0; i < 256; i++) c.blocks[i] = Block.Stone; // y = 0 floor
  }
  return w;
}
const seq = (s0 = 1) => { let s = s0; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
const P = (x: number, z: number) => ({ id: 'p', x, y: 1, z, alive: true });
const run = (sim: CreatureSim, secs: number, players: ReturnType<typeof P>[], night = false) => {
  const attacks = [];
  for (let i = 0; i < secs / 0.05; i++) attacks.push(...sim.update(0.05, players, night, false));
  return attacks;
};

describe('pathfinding', () => {
  it('finds a way around a wall and refuses to walk into lava', () => {
    const w = flatWorld();
    for (let z = -6; z <= 6; z++) for (let y = 1; y <= 3; y++) w.setBlock(5, y, z, Block.Stone);
    const path = findPath(w, { x: 0.5, y: 1, z: 0.5 }, { x: 10.5, z: 0.5 });
    expect(path).not.toBeNull();
    const last = path![path!.length - 1];
    expect(Math.floor(last.x)).toBe(10);
    expect(path!.some((n) => Math.abs(n.z) >= 6)).toBe(true); // went round the end of the wall
    for (let x = 2; x <= 3; x++) for (let z = -2; z <= 2; z++) w.setBlock(x, 0, z, Block.Lava);
    const p2 = findPath(w, { x: 0.5, y: 1, z: 0.5 }, { x: 4.5, z: 0.5 });
    expect(p2!.every((n) => !(n.x > 2 && n.x < 4 && Math.abs(n.z) < 2.5))).toBe(true);
  });

  it('a hunter that loses its way uses a path to get around the wall', () => {
    const w = flatWorld();
    for (let z = -5; z <= 5; z++) for (let y = 1; y <= 3; y++) w.setBlock(5, y, z, Block.Stone);
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    const c = sim.spawnAt('scuttler', 9.5, 1, 0.5);
    c.ai = 'chase'; c.lastSeen = { x: 0.5, z: 0.5 }; c.target = 'p';
    run(sim, 10, [P(0.5, 0.5)], true);
    expect(c.body.x).toBeLessThan(5);
  });
});

describe('living creatures', () => {
  it('herds sleep at night and wake when someone walks right up', () => {
    const sim = new CreatureSim(flatWorld(), 'verdania', 0, seq(3));
    const g = sim.spawnAt('grazer', 10.5, 1, 0.5);
    g.temper = 'shy';
    run(sim, 30, [P(-20, -20)], true);
    expect(g.ai).toBe('sleep');
    run(sim, 0.2, [P(g.body.x + 1, g.body.z)], true);
    expect(g.ai).not.toBe('sleep');
  });

  it('curious animals come closer; shy ones keep away', () => {
    const sim = new CreatureSim(flatWorld(), 'verdania', 0, seq(5));
    const curious = sim.spawnAt('vulpin', 9.5, 1, 0.5); curious.temper = 'curious';
    const shy = sim.spawnAt('vulpin', 4.5, 1, 6.5); shy.temper = 'shy';
    const d0 = Math.hypot(curious.body.x, curious.body.z);
    run(sim, 2, [P(0.5, 0.5)]);
    expect(Math.hypot(curious.body.x, curious.body.z)).toBeLessThan(d0);
    expect(['flee', 'wander', 'idle', 'eat']).toContain(shy.ai);
    expect(Math.hypot(shy.body.x, shy.body.z)).toBeGreaterThan(5);
  });

  it('noise: hostiles come to investigate, animals bolt', () => {
    const sim = new CreatureSim(flatWorld(), 'verdania', 0, seq());
    const h = sim.spawnAt('trooper', 15.5, 1, 15.5);
    const g = sim.spawnAt('grazer', 3.5, 1, 3.5);
    sim.noise(0.5, 1, 0.5, 22);
    expect(h.ai).toBe('investigate');
    expect(h.lastSeen).toEqual({ x: 0.5, z: 0.5 });
    expect(g.ai).toBe('flee');
  });
});

describe('combat roles', () => {
  it('combat droids telegraph (aim) before firing blaster bolts', () => {
    const sim = new CreatureSim(flatWorld(), 'verdania', 0, seq());
    const t = sim.spawnAt('trooper', 9.5, 1, 0.5);
    let aimed = false, shot = false;
    for (let i = 0; i < 80; i++) {
      sim.update(0.05, [P(0.5, 0.5)], false, false);
      if (t.ai === 'aim') aimed = true;
      if (sim.projectiles.length) { shot = true; break; }
    }
    expect(aimed).toBe(true);
    expect(shot).toBe(true);
    expect(aimed && shot).toBe(true);
  });

  it('the juggernaut blocks hits from the front, not from behind', () => {
    const sim = new CreatureSim(flatWorld(), 'verdania', 0, seq());
    const j = sim.spawnAt('juggernaut', 0.5, 1, 0.5);
    j.yaw = 0; // facing −Z
    sim.damage(j, 10, 0.5, -5); // from the front
    const front = CREATURE_SPEC.juggernaut.health - j.health;
    expect(sim.events.some((e) => e.type === 'block')).toBe(true);
    j.health = CREATURE_SPEC.juggernaut.health;
    sim.damage(j, 10, 0.5, 6); // from behind
    const back = CREATURE_SPEC.juggernaut.health - j.health;
    expect(front).toBeLessThan(back * 0.5);
  });

  it('village sentinels ignore players, fight hostiles near home, and turn on a player who hits them', () => {
    const sim = new CreatureSim(flatWorld(), 'verdania', 0, seq());
    const s = sim.spawnAt('sentinel', 0.5, 1, 0.5);
    s.home = { x: 0.5, y: 1, z: 0.5 };
    const foe = sim.spawnAt('scuttler', 6.5, 1, 0.5);
    foe.temper = 'territorial';
    let hitPlayer = 0;
    for (let i = 0; i < 80; i++) hitPlayer += sim.update(0.05, [P(-3, -3)], false, false).filter((a) => a.creatureId === s.id).length;
    expect(hitPlayer).toBe(0);
    expect(foe.health).toBeLessThan(CREATURE_SPEC.scuttler.health);
    sim.damage(s, 2, -3, -3); // the player hits it
    for (let i = 0; i < 80; i++) hitPlayer += sim.update(0.05, [P(-3, -3)], false, false).filter((a) => a.creatureId === s.id).length;
    expect(hitPlayer).toBeGreaterThan(0);
  });

  it('deaths are reported for the death animation and the network form carries health and variant', () => {
    const sim = new CreatureSim(flatWorld(), 'verdania', 0, seq());
    const g = sim.spawnAt('glider', 3.5, 6, 3.5);
    expect(creatureToNet(g)).toHaveLength(9);
    expect(creatureToNet(g)[7]).toBe(100);
    sim.damage(g, 99, 0, 0);
    expect(sim.events.find((e) => e.type === 'death')).toMatchObject({ type: 'death', kind: 'glider', id: g.id });
    expect(CREATURE_KINDS.slice(0, 10)).toEqual(['grazer', 'scuttler', 'stalker', 'warden', 'drone', 'brute', 'vulpin', 'rollo', 'tinker', 'sentry']);
  });
});

describe('droid jobs', () => {
  it('a porter harvests ripe wheat near its owner; a medic heals its owner and pets', () => {
    const w = flatWorld();
    w.setBlock(3, 1, 3, Block.Wheat);
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    sim.spawnCompanion('porter', 'p', 1.5, 1, 1.5);
    const medic = sim.spawnCompanion('medic', 'p', 0.5, 1, 1.5);
    const pet = sim.spawnCompanion('vulpin', 'p', -1.5, 1, 0.5, 4);
    medic.timer = 0;
    let harvest = false, heal = false;
    for (let i = 0; i < 100; i++) {
      sim.update(0.05, [P(0.5, 0.5)], false, false);
      if (sim.events.some((e) => e.type === 'harvest')) harvest = true;
      if (sim.events.some((e) => e.type === 'heal' && e.owner === 'p')) heal = true;
    }
    expect(harvest).toBe(true);
    expect(heal).toBe(true);
    expect(pet.health).toBeGreaterThan(4);
  });

  it('companions are knocked down but never destroyed', () => {
    const sim = new CreatureSim(flatWorld(), 'verdania', 0, seq());
    const r = sim.spawnCompanion('rollo', 'p', 0.5, 1, 0.5);
    expect(sim.damage(r, 999, 3, 3)).toBeNull();
    expect(r.health).toBe(1);
    expect(sim.list).toContain(r);
  });
});

describe('spawning', () => {
  it('villages get security droids; spawns follow the planet table', () => {
    const w = new World(777, 'verdania');
    let site = null as ReturnType<typeof regionStructure>;
    for (let rx = -6; rx <= 6 && !site; rx++) for (let rz = -6; rz <= 6 && !site; rz++) {
      const s = regionStructure(777, 'verdania', rx, rz, (x, z) => w.generator.heightAt(x, z));
      if (s?.kind === 'village') site = s;
    }
    expect(site).not.toBeNull();
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) w.ensureChunk(Math.floor(site!.x / 16) + dx, Math.floor(site!.z / 16) + dz);
    const sim = new CreatureSim(w, 'verdania', 6, seq());
    const y = w.surfaceY(site!.x + 12, site!.z + 12);
    sim.update(0.05, [{ id: 'p', x: site!.x + 12, y, z: site!.z + 12, alive: true }], false, false);
    const guards = sim.list.filter((c) => c.kind === 'sentinel');
    expect(guards.length).toBe(2);
    expect(guards.every((g) => g.home && Math.hypot(g.home.x - site!.x, g.home.z - site!.z) < 2)).toBe(true);
    // Daytime natural spawns on Verdania are never night hunters.
    for (let i = 0; i < 200; i++) sim.update(0.05, [{ id: 'p', x: site!.x + 12, y, z: site!.z + 12, alive: true }], false, false);
    expect(sim.list.some((c) => c.kind === 'stalker' || c.kind === 'drone' || c.kind === 'brute')).toBe(false);
  });
});
