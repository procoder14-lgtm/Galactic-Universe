import { describe, expect, it } from 'vitest';
import { Block, PROTOCOL_VERSION, type ServerMessage } from '@galactic/shared';
import { CROP_GROW_MS } from '@galactic/game-core';
import { Room } from './room.js';

const conn = () => { const sent: ServerMessage[] = []; return { sent, send: (m: ServerMessage) => sent.push(m), close: () => {} }; };

function setup() {
  let t = 0;
  const room = new Room('g', 4242, 'verdania', undefined, () => t);
  const c = conn();
  const p = room.join(c, 'Farmer', PROTOCOL_VERSION)!;
  return { room, c, p, advance: (ms: number) => { t += ms; } };
}

describe('multiplayer farming (server-authoritative)', () => {
  it('till with a hoe, plant seeds, crops grow and are broadcast', () => {
    const { room, c, p, advance } = setup();
    const x = Math.floor(p.pos.x) + 2, z = Math.floor(p.pos.z);
    const y = room.world.surfaceY(x, z) - 1;
    room.world.setBlock(x, y, z, Block.Grass);
    room.world.setBlock(x, y + 1, z, Block.Air);
    p.inventory.add('hoe', 1); p.inventory.add('seeds', 2);
    advance(1000);
    room.handle(p.id, { t: 'place', x, y: y + 1, z, item: 'hoe', seq: 1, target: { x, y, z } });
    expect(room.world.getBlock(x, y, z)).toBe(Block.Farmland);
    advance(1000);
    room.handle(p.id, { t: 'place', x, y: y + 1, z, item: 'seeds', seq: 2 });
    expect(room.world.getBlock(x, y + 1, z)).toBe(Block.WheatSprout);
    expect(p.inventory.count('seeds')).toBe(1);
    for (let i = 0; i < (CROP_GROW_MS / 100) + 60; i++) room.tick(0.1);
    expect(room.world.getBlock(x, y + 1, z)).toBe(Block.Wheat);
    expect(c.sent.some((m) => m.t === 'block' && m.block === Block.Wheat)).toBe(true);
    // Crops survive a restart through the persisted room state.
    room.handle(p.id, { t: 'place', x: x + 1, y: y + 1, z, item: 'seeds', seq: 3 });
    const state = JSON.parse(JSON.stringify(room.persistentState()));
    const room2 = new Room('g', 4242, 'verdania', { seed: 4242, planet: 'verdania', edits: room.world.exportEdits(), state });
    expect(Object.keys(room2.crops).length).toBe(Object.keys(room.crops).length);
  });
});

describe('creatures and combat (server-authoritative)', () => {
  it('creatures are broadcast to clients', () => {
    const { room, c, p } = setup();
    room.creatures.spawnAt('grazer', p.pos.x + 3, p.pos.y, p.pos.z);
    room.tick(0.1);
    const m = c.sent.filter((x) => x.t === 'creatures').pop();
    expect(m && m.t === 'creatures' && m.list.length).toBeGreaterThan(0);
  });

  it('melee only hits in reach, respects cooldown, and drops loot on kill', () => {
    const { room, p, advance } = setup();
    room.handle(p.id, { t: 'loadout', suit: 'bulwark', look: { primary: 0, accent: 0, helmet: 0 } }); // neutral damage passive
    const far = room.creatures.spawnAt('grazer', p.pos.x + 20, p.pos.y, p.pos.z);
    advance(1000);
    room.handle(p.id, { t: 'attack', creature: far.id, item: null, seq: 1 });
    expect(far.health).toBe(8);
    const near = room.creatures.spawnAt('grazer', p.pos.x + 1.5, p.pos.y, p.pos.z);
    p.inventory.add('energy_blade', 1);
    room.handle(p.id, { t: 'attack', creature: near.id, item: 'energy_blade', seq: 2 });
    expect(near.health).toBe(1);
    room.handle(p.id, { t: 'attack', creature: near.id, item: 'energy_blade', seq: 3 }); // too soon
    expect(near.health).toBe(1);
    advance(500);
    near.body.x = p.pos.x + 1.5; near.body.z = p.pos.z; near.body.y = p.pos.y;
    room.handle(p.id, { t: 'attack', creature: near.id, item: 'energy_blade', seq: 4 });
    expect(room.creatures.get(near.id)).toBeUndefined();
    expect(p.inventory.count('raw_meat')).toBe(2);
  });

  it('cannot attack with a weapon the player does not own', () => {
    const { room, p, advance } = setup();
    const c = room.creatures.spawnAt('grazer', p.pos.x + 1.5, p.pos.y, p.pos.z);
    advance(1000);
    room.handle(p.id, { t: 'attack', creature: c.id, item: 'energy_blade', seq: 1 });
    expect(c.health).toBe(8);
  });

  it('blaster shots consume energy cells and hit creatures in line of fire', () => {
    const { room, c, p, advance } = setup();
    p.inventory.add('blaster', 1); p.inventory.add('energy_cell', 2);
    const cr = room.creatures.spawnAt('scuttler', p.pos.x, p.pos.y + 1, p.pos.z - 6);
    advance(1000);
    room.handle(p.id, { t: 'shoot', dir: { x: 0, y: -0.1, z: -1 }, item: 'blaster', seq: 1 });
    expect(p.inventory.count('energy_cell')).toBe(1);
    expect(cr.health).toBeCloseTo(10 - 6 * 1.15); // Striker passive +15%
    expect(c.sent.some((m) => m.t === 'shot')).toBe(true);
    advance(1000);
    room.handle(p.id, { t: 'shoot', dir: { x: 0, y: 0, z: 1 }, item: 'blaster', seq: 2 });
    advance(1000);
    room.handle(p.id, { t: 'shoot', dir: { x: 0, y: 0, z: 1 }, item: 'blaster', seq: 3 });
    expect(c.sent.some((m) => m.t === 'reject' && m.reason === 'no Energy Cell')).toBe(true);
  });

  it('hostile creatures damage players; death blocks actions until respawn', () => {
    const { room, c, p } = setup();
    p.vitals.health = 2;
    p.combat.shield = 0; p.combat.sinceHit = 0; // shields down
    const s = room.creatures.spawnAt('stalker', p.pos.x + 0.9, p.pos.y, p.pos.z);
    s.ai = 'attack'; s.target = p.id;
    room.time = 0; // midnight
    for (let i = 0; i < 30 && !p.dead; i++) { s.body.x = p.pos.x + 0.9; s.body.z = p.pos.z; s.body.y = p.pos.y; room.tick(0.1); }
    expect(p.dead).toBe(true);
    expect(c.sent.some((m) => m.t === 'vitals' && m.dead)).toBe(true);
    const x = Math.floor(p.pos.x), z = Math.floor(p.pos.z), y = Math.floor(p.pos.y) - 1;
    const before = room.world.getBlock(x, y, z);
    room.handle(p.id, { t: 'break', x, y, z, seq: 9 });
    expect(room.world.getBlock(x, y, z)).toBe(before);
    room.handle(p.id, { t: 'respawn' });
    expect(p.dead).toBe(false);
    expect(p.vitals.health).toBe(20);
  });
});

describe('player trading', () => {
  const two = () => {
    const room = new Room('t', 7, 'verdania');
    const ca = conn(), cb = conn();
    const a = room.join(ca, 'Ann', PROTOCOL_VERSION)!, b = room.join(cb, 'Ben', PROTOCOL_VERSION)!;
    return { room, a, b, ca, cb };
  };
  it('swaps items atomically when accepted', () => {
    const { room, a, b, cb, ca } = two();
    a.inventory.add('star_crystal', 3);
    b.inventory.add('iron_ingot', 5);
    room.handle(a.id, { t: 'trade_offer', to: b.id, give: [{ item: 'star_crystal', count: 2 }], want: [{ item: 'iron_ingot', count: 4 }] });
    const offer = cb.sent.find((m) => m.t === 'trade_offer');
    expect(offer && offer.t === 'trade_offer' && offer.from.name).toBe('Ann·guest');
    room.handle(b.id, { t: 'trade_respond', id: (offer as { id: number }).id, accept: true });
    expect(a.inventory.count('star_crystal')).toBe(1);
    expect(a.inventory.count('iron_ingot')).toBe(4);
    expect(b.inventory.count('star_crystal')).toBe(2);
    expect(b.inventory.count('iron_ingot')).toBe(1);
    expect(ca.sent.some((m) => m.t === 'trade_result' && m.status === 'accepted')).toBe(true);
  });
  it('rejects offers of items you do not own, and fails safely if items vanished', () => {
    const { room, a, b, ca, cb } = two();
    room.handle(a.id, { t: 'trade_offer', to: b.id, give: [{ item: 'blaster', count: 1 }], want: [] });
    expect(ca.sent.some((m) => m.t === 'trade_result' && m.status === 'failed')).toBe(true);
    a.inventory.add('coal', 2);
    room.handle(a.id, { t: 'trade_offer', to: b.id, give: [{ item: 'coal', count: 2 }], want: [] });
    a.inventory.remove('coal', 2); // spent before Ben accepts
    const offer = cb.sent.find((m) => m.t === 'trade_offer') as { id: number };
    const bBefore = JSON.stringify(b.inventory.snapshot());
    room.handle(b.id, { t: 'trade_respond', id: offer.id, accept: true });
    expect(JSON.stringify(b.inventory.snapshot())).toBe(bBefore);
    expect(cb.sent.some((m) => m.t === 'trade_result' && m.status === 'failed')).toBe(true);
  });
  it('only the recipient can accept, and junk payloads are refused', () => {
    const { room, a, b, cb } = two();
    a.inventory.add('coal', 1);
    room.handle(a.id, { t: 'trade_offer', to: b.id, give: [{ item: 'coal', count: 1 }], want: [] });
    const offer = cb.sent.find((m) => m.t === 'trade_offer') as { id: number };
    room.handle(a.id, { t: 'trade_respond', id: offer.id, accept: true }); // sender can't self-accept
    expect(b.inventory.count('coal')).toBe(0);
    room.handle(a.id, { t: 'trade_offer', to: b.id, give: [{ item: 'coal', count: -5 }], want: [] } as never);
    room.handle(a.id, { t: 'trade_offer', to: b.id, give: 'lots' as never, want: [] });
    expect(cb.sent.filter((m) => m.t === 'trade_offer').length).toBe(1);
  });
});

describe('exosuits in multiplayer (server-authoritative)', () => {
  const setup2 = () => {
    let t = 0;
    const room = new Room('x', 4242, 'verdania', undefined, () => t);
    const ca = conn(), cb = conn();
    const a = room.join(ca, 'Ann', PROTOCOL_VERSION)!, b = room.join(cb, 'Ben', PROTOCOL_VERSION)!;
    return { room, a, b, ca, cb, adv: (ms: number) => { t += ms; } };
  };
  const at = (p: { pos: { x: number; y: number; z: number } }) => ({ ...p.pos });

  it('loadout is validated and broadcast; bogus suits ignored', () => {
    const { room, a, cb } = setup2();
    room.handle(a.id, { t: 'loadout', suit: 'bulwark', look: { primary: 0x123456, accent: 0xffffff, helmet: 2 } });
    expect(a.combat.suit).toBe('bulwark');
    expect(cb.sent.some((m) => m.t === 'look' && m.suit === 'bulwark' && m.look.helmet === 2)).toBe(true);
    room.handle(a.id, { t: 'loadout', suit: 'godmode', look: { primary: 1, accent: 1, helmet: 0 } });
    expect(a.combat.suit).toBe('bulwark');
  });

  it('Pulse Wave damages creatures server-side and respects energy/cooldown', () => {
    const { room, a, cb } = setup2();
    const c = room.creatures.spawnAt('scuttler', a.pos.x + 2, a.pos.y, a.pos.z);
    room.handle(a.id, { t: 'ability', ability: 'pulse', rank: 3, pos: at(a), dir: { x: 0, y: 0, z: -1 } });
    expect(room.creatures.get(c.id)).toBeUndefined();
    expect(cb.sent.some((m) => m.t === 'fx' && m.ability === 'pulse')).toBe(true);
    const e = a.combat.energy;
    room.handle(a.id, { t: 'ability', ability: 'pulse', rank: 1, pos: at(a), dir: { x: 0, y: 0, z: -1 } });
    expect(a.combat.energy).toBe(e); // on cooldown: nothing spent
    room.handle(a.id, { t: 'ability', ability: 'veil', rank: 1, pos: at(a), dir: { x: 0, y: 0, z: -1 } }); // not a Striker ability
    expect(a.combat.veilT).toBe(0);
  });

  it('Restore heals nearby allies; shields absorb creature hits; Veil hides from creatures', () => {
    const { room, a, b } = setup2();
    room.handle(a.id, { t: 'loadout', suit: 'aegis', look: { primary: 0, accent: 0, helmet: 0 } });
    a.combat.energy = 110;
    b.vitals.health = 5;
    b.pos = { ...a.pos, x: a.pos.x + 2 };
    room.handle(a.id, { t: 'ability', ability: 'restore', rank: 1, pos: at(a), dir: { x: 0, y: 0, z: -1 } });
    expect(b.vitals.health).toBe(11);
    b.combat.shield = 10; b.combat.sinceHit = 0;
    const s = room.creatures.spawnAt('scuttler', b.pos.x + 0.9, b.pos.y, b.pos.z);
    s.ai = 'attack'; s.target = b.id;
    for (let i = 0; i < 15; i++) { s.body.x = b.pos.x + 0.9; s.body.z = b.pos.z; s.body.y = b.pos.y; room.tick(0.1); }
    expect(b.vitals.health).toBe(11); // shield took it
    room.handle(a.id, { t: 'loadout', suit: 'nightveil', look: { primary: 0, accent: 0, helmet: 0 } });
    a.combat.energy = 120;
    room.handle(a.id, { t: 'ability', ability: 'veil', rank: 1, pos: at(a), dir: { x: 0, y: 0, z: -1 } });
    expect(a.combat.veilT).toBeGreaterThan(0);
  });

  it('dash/blink get a movement allowance; plain teleports are still corrected', () => {
    const { room, a, ca, adv } = setup2();
    room.handle(a.id, { t: 'loadout', suit: 'nightveil', look: { primary: 0, accent: 0, helmet: 0 } });
    a.combat.energy = 120;
    adv(1000);
    room.handle(a.id, { t: 'ability', ability: 'blink', rank: 1, pos: at(a), dir: { x: 1, y: 0, z: 0 } });
    adv(100);
    const before = ca.sent.filter((m) => m.t === 'correct').length;
    room.handle(a.id, { t: 'move', pos: { x: a.pos.x + 12, y: a.pos.y, z: a.pos.z }, yaw: 0, pitch: 0, seq: 1 });
    expect(ca.sent.filter((m) => m.t === 'correct').length).toBe(before);
    adv(2000);
    room.handle(a.id, { t: 'move', pos: { x: a.pos.x + 60, y: a.pos.y, z: a.pos.z }, yaw: 0, pitch: 0, seq: 2 });
    expect(ca.sent.filter((m) => m.t === 'correct').length).toBe(before + 1);
  });
});

describe('account progression in multiplayer', () => {
  it('kills award XP + credits; ranks and upgrades are server-validated and used in combat', () => {
    const t = 0;
    const room = new Room('prog', 4242, 'verdania', undefined, () => t);
    const c = conn();
    const p = room.join(c, 'Ace', PROTOCOL_VERSION, { accountId: '42', name: 'Ace', record: null, profile: null })!;
    // Plenty of XP from a boss-sized kill.
    room.reward(p, 'warden');
    expect(p.profile.progression.rank).toBeGreaterThan(1);
    expect(p.profile.credits).toBe(120);
    const prog = c.sent.filter((m) => m.t === 'progress').pop();
    expect(prog && prog.t === 'progress' && prog.gained?.xp).toBe(250);
    // Rank up Pulse Wave twice (costs 1 then 2 points).
    const pts = p.profile.progression.abilityPoints;
    room.handle(p.id, { t: 'rank_ability', ability: 'pulse' });
    expect(p.profile.progression.abilityRanks.pulse).toBe(2);
    expect(p.profile.progression.abilityPoints).toBe(pts - 1);
    room.handle(p.id, { t: 'rank_ability', ability: 'nonsense' });
    // Rank 2 pulse reaches 7 blocks (rank 1: 6).
    const cr = room.creatures.spawnAt('scuttler', p.pos.x + 6.6, p.pos.y, p.pos.z);
    room.handle(p.id, { t: 'ability', ability: 'pulse', rank: 1, pos: { ...p.pos }, dir: { x: 0, y: 0, z: -1 } });
    expect(cr.health).toBeLessThan(10);
    // Weapon upgrade spends account credits + materials.
    p.inventory.add('plasteel', 1);
    room.handle(p.id, { t: 'upgrade_weapon', item: 'blaster' });
    expect(p.profile.progression.weaponLevels.blaster).toBe(1);
    expect(p.profile.credits).toBeLessThan(140);
    // Profiles are included in the write-through flush.
    const d = room.takeDirty();
    expect(d.profiles.some(([id]) => id === '42')).toBe(true);
  });
});

describe('v0.6 multiplayer: new weapons, taming, droids, crafting table', () => {
  it('scatter cannon fires 6 pellets; kunai use themselves as ammo', () => {
    const { room, c, p, advance } = setup();
    p.inventory.add('scatter_gun', 1); p.inventory.add('energy_cell', 1); p.inventory.add('kunai', 2);
    advance(2000);
    room.handle(p.id, { t: 'shoot', dir: { x: 0, y: 0, z: -1 }, item: 'scatter_gun', seq: 1 });
    expect(c.sent.filter((m) => m.t === 'shot' && m.item === 'scatter_gun')).toHaveLength(6);
    advance(2000);
    room.handle(p.id, { t: 'shoot', dir: { x: 0, y: 0, z: -1 }, item: 'kunai', seq: 2 });
    expect(p.inventory.count('kunai')).toBe(1);
  });

  it('deploy a droid, tame a vulpin, and droids return to the inventory on leave', () => {
    const { room, p } = setup();
    p.inventory.add('droid_tinker', 1); p.inventory.add('raw_meat', 3);
    const slotOf = (item: string) => p.inventory.slots.findIndex((s) => s?.item === item);
    room.handle(p.id, { t: 'droid', slot: slotOf('droid_tinker') });
    expect(room.creatures.companionsOf(p.id).map((c) => c.kind)).toEqual(['tinker']);
    const v = room.creatures.spawnAt('vulpin', p.pos.x + 1, p.pos.y, p.pos.z);
    for (let i = 0; i < 3 && !v.owner; i++) room.handle(p.id, { t: 'tame', creature: v.id, slot: slotOf('raw_meat') });
    expect(v.owner).toBe(p.id);
    room.leave(p.id);
    expect(v.owner).toBeUndefined();
  });

  it('3×3 recipes need a crafting table nearby', () => {
    const { room, p } = setup();
    // Away from the spawn outpost (which has a Fabricator).
    p.pos = { x: 400.5, y: 60, z: 400.5 };
    room.world.ensureChunk(25, 25);
    p.pos.y = room.world.surfaceY(400, 400) + 0.05;
    p.inventory.add('cobble', 3); p.inventory.add('stick', 2);
    const start = p.inventory.count('stone_pick'); // starter kit has one
    room.handle(p.id, { t: 'craft', recipe: 'stone_pick', seq: 1 });
    expect(p.inventory.count('stone_pick')).toBe(start);
    room.world.setBlock(Math.floor(p.pos.x) + 2, Math.floor(p.pos.y), Math.floor(p.pos.z), Block.Workbench);
    room.handle(p.id, { t: 'craft', recipe: 'stone_pick', seq: 2 });
    expect(p.inventory.count('stone_pick')).toBe(start + 1);
  });
});

describe('v0.10 multiplayer creatures', () => {
  it('broadcasts creatures with health and variant, death effects, and worker-droid harvests', () => {
    const { room, c, p } = setup();
    const g = room.creatures.spawnAt('grazer', p.pos.x + 30, p.pos.y, p.pos.z);
    room.tick(0.12);
    const msg = [...c.sent].reverse().find((m) => m.t === 'creatures');
    expect(msg && msg.t === 'creatures' && msg.list.find((e) => e[0] === g.id)?.length).toBe(9);
    room.creatures.damage(g, 99, p.pos.x, p.pos.z);
    room.tick(0.05);
    expect(c.sent.some((m) => m.t === 'cfx' && m.fx.some((f) => f.k === 'death' && f.id === g.id))).toBe(true);
    // Porter droid harvests ripe wheat beside its owner and replants it.
    const x = Math.floor(p.pos.x) + 2, z = Math.floor(p.pos.z), y = Math.floor(p.pos.y);
    room.world.setBlock(x, y - 1, z, Block.Farmland);
    room.world.setBlock(x, y, z, Block.Wheat);
    p.inventory.add('droid_porter', 1);
    room.handle(p.id, { t: 'droid', slot: p.inventory.slots.findIndex((s) => s?.item === 'droid_porter') });
    const wheat0 = p.inventory.count('wheat');
    for (let i = 0; i < 100 && p.inventory.count('wheat') === wheat0; i++) room.tick(0.05);
    expect(p.inventory.count('wheat')).toBeGreaterThan(wheat0);
    expect(room.world.getBlock(x, y, z)).toBe(Block.WheatSprout);
  });
});
