import { describe, expect, it } from 'vitest';
import { Block } from '@galactic/shared';
import { CreatureSim } from './creatures.js';
import { World } from './world.js';
import { ABILITIES, SUITS, absorbDamage, castAbility, newCombatState, tickCombat } from './suits.js';
import { addXp, newProgression, rankUpAbility, unlockSuit, upgradeWeapon, xpForRank, rareDrop } from './progression.js';
import { blinkTarget, mantleTarget, sideWall, wallAhead } from './parkour.js';
import { Inventory } from './inventory.js';

function flatWorld() {
  const w = new World(1, 'verdania');
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
    const c = w.ensureChunk(x, z);
    c.blocks.fill(0);
    for (let i = 0; i < 256; i++) c.blocks[i] = Block.Stone;
  }
  return w;
}
const seq = () => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
const P = (o: Partial<{ x: number; y: number; z: number; hidden: boolean }> = {}) => ({ id: 'p', x: 0.5, y: 1, z: 0.5, alive: true, ...o });

describe('exosuits & abilities', () => {
  it('damage goes overshield → shield → armour-reduced health; dash is invulnerable', () => {
    const c = newCombatState('bulwark');
    expect(c.shield).toBe(18);
    c.overshield = 5;
    expect(absorbDamage(c, 20)).toBe(0); // 5 overshield + 15 shield
    expect(c.shield).toBe(3);
    expect(absorbDamage(c, 13)).toBeCloseTo(10 * 0.6);
    c.dashT = 0.1;
    expect(absorbDamage(c, 50)).toBe(0);
  });
  it('shields regenerate only after 3 s without damage; energy regenerates', () => {
    const c = newCombatState('striker');
    absorbDamage(c, 10);
    c.energy = 0;
    tickCombat(c, 2);
    expect(c.shield).toBe(0);
    tickCombat(c, 2);
    expect(c.shield).toBeGreaterThan(0);
    expect(c.energy).toBeCloseTo(16);
  });
  it('casting costs energy, respects cooldowns and ranks', () => {
    const c = newCombatState('nightveil');
    const r1 = castAbility(c, 1, {});
    expect(r1).toMatchObject({ ok: true, ability: 'veil', rank: 1 });
    expect(c.veilT).toBe(6);
    expect(castAbility(c, 1, {})).toMatchObject({ ok: false, reason: 'cooldown' });
    c.energy = 5;
    expect(castAbility(c, 0, {})).toMatchObject({ ok: false, reason: 'Not enough energy' });
    c.energy = 100;
    const r3 = castAbility(c, 2, { blink: 3 });
    expect(r3).toMatchObject({ ok: true, extent: ABILITIES.blink.extent[2] });
  });
  it('every suit has three valid abilities and sane stats', () => {
    for (const s of Object.values(SUITS)) {
      expect(s.abilities.every((a) => ABILITIES[a])).toBe(true);
      expect(s.armor).toBeLessThanOrEqual(0.6);
    }
  });
});

describe('progression', () => {
  it('XP levels up and grants ability points; ranks cost points', () => {
    const p = newProgression();
    expect(addXp(p, xpForRank(1) + xpForRank(2))).toBe(2);
    expect(p.rank).toBe(3);
    expect(rankUpAbility(p, 'dash')).toBeNull(); // costs 1
    expect(p.abilityRanks.dash).toBe(2);
    expect(rankUpAbility(p, 'dash')).toMatch(/Needs 2/);
  });
  it('suit unlocks and weapon upgrades consume credits and materials', () => {
    const p = newProgression(); const inv = new Inventory(); const wallet = { credits: 500 };
    expect(unlockSuit(p, 'bulwark', inv, wallet)).toBe('Missing materials');
    inv.add('plasteel', 12);
    expect(unlockSuit(p, 'bulwark', inv, wallet)).toBeNull();
    expect(wallet.credits).toBe(200);
    expect(inv.count('plasteel')).toBe(4);
    expect(upgradeWeapon(p, 'blaster', inv, wallet)).toBeNull();
    expect(p.weaponLevels.blaster).toBe(1);
    expect(rareDrop('warden', 0.5)).toEqual({ item: 'rift_shard', count: 3 });
    expect(rareDrop('grazer', 0.1)).toBeNull();
  });
});

describe('parkour helpers', () => {
  it('detect side walls, walls ahead, ledges and safe blink spots', () => {
    const w = flatWorld();
    const solid = (x: number, y: number, z: number) => w.solidAt(x, y, z);
    for (let y = 1; y <= 2; y++) for (let z = -5; z <= 5; z++) w.setBlock(1, y, z, Block.Stone); // wall at x=1
    const b = { x: 0.6, y: 1, z: 0.5, vx: 0, vy: 0, vz: 0, onGround: true };
    expect(sideWall(b, 0, solid)).toBe(1); // facing -z, wall on the right (+x)
    expect(wallAhead(b, -Math.PI / 2, solid)).toBe(true); // facing +x
    expect(mantleTarget(b, -Math.PI / 2, solid)).toBe(3); // 2-high wall → stand on y=3
    const t = blinkTarget({ x: -5.5, y: 2.6, z: 0.5 }, { x: 1, y: 0, z: 0 }, 20, solid)!;
    expect(t.x).toBeLessThan(1);
    expect(solid(Math.floor(t.x), t.y, Math.floor(t.z))).toBe(false);
  });
});

describe('new enemies', () => {
  it('drones hover and shoot projectiles that damage the player', () => {
    const w = flatWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    const d = sim.spawnAt('drone', 10.5, 5, 0.5);
    let hits = 0;
    for (let i = 0; i < 160; i++) hits += sim.update(0.05, [P()], true, false).filter((a) => a.creatureId === -1).length;
    expect(d.body.y).toBeGreaterThan(3);
    expect(hits).toBeGreaterThan(0);
  });
  it('brutes wind up, charge and knock the player back', () => {
    const w = flatWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    const b = sim.spawnAt('brute', 7.5, 1, 0.5);
    b.ai = 'chase';
    const seen = new Set<string>();
    let knock = false;
    for (let i = 0; i < 80; i++) { for (const a of sim.update(0.05, [P()], true, false)) if (a.knockback) knock = true; seen.add(b.ai); }
    expect(seen.has('windup')).toBe(true);
    expect(seen.has('charge')).toBe(true);
    expect(knock).toBe(true);
  });
  it('veiled players are not seen; radius damage kills nearby enemies', () => {
    const w = flatWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    const s = sim.spawnAt('scuttler', 6.5, 1, 0.5);
    sim.update(0.05, [P({ hidden: true })], true, false);
    expect(s.ai).not.toBe('chase');
    const kills = sim.damageRadius(6.5, 1.3, 0.5, 5, 30);
    expect(kills.map((k) => k.kind)).toEqual(['scuttler']);
  });
  it('defence: ops enemies attack the objective when no player is visible', () => {
    const w = flatWorld();
    const sim = new CreatureSim(w, 'verdania', 0, seq());
    sim.objective = { x: 0.5, y: 1, z: 20.5 };
    const s = sim.spawnAt('scuttler', 0.5, 1, 17.5); s.ops = true;
    for (let y = 1; y < 5; y++) for (let x = -6; x <= 6; x++) w.setBlock(x, y, 10, Block.Stone); // hide the player
    let hit = false;
    for (let i = 0; i < 100 && !hit; i++) { sim.update(0.05, [P()], false, false); hit = sim.events.some((e) => e.type === 'objective_hit'); }
    expect(hit).toBe(true);
  });
});
