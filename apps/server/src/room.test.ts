import { describe, expect, it } from 'vitest';
import { Block, PROTOCOL_VERSION, type ServerMessage } from '@galactic/shared';
import { Room, parseClientMessage, sanitizeName } from './room.js';

function fakeConn() {
  const sent: ServerMessage[] = [];
  return { sent, send: (m: ServerMessage) => sent.push(m), close: () => {} };
}

describe('authoritative room', () => {
  let t = 0;
  const clock = () => t;

  it('welcomes players with the world seed and a starter inventory', () => {
    const room = new Room('test', 123, 'verdania', undefined, clock);
    const c = fakeConn();
    const p = room.join(c, 'Ada', PROTOCOL_VERSION)!;
    const w = c.sent.find((m) => m.t === 'welcome');
    expect(w && w.t === 'welcome' && w.seed).toBe(123);
    expect(p.inventory.count('planks')).toBe(32);
  });

  it('rejects wrong protocol versions', () => {
    const room = new Room('test', 1, 'verdania', undefined, clock);
    const c = fakeConn();
    expect(room.join(c, 'x', 999)).toBeNull();
    expect(c.sent[0].t).toBe('error');
  });

  it('validates breaks: in reach is accepted and broadcast, far away is rejected', () => {
    t = 0;
    const room = new Room('test', 123, 'verdania', undefined, clock);
    const a = fakeConn(), b = fakeConn();
    const pa = room.join(a, 'A', PROTOCOL_VERSION)!;
    room.join(b, 'B', PROTOCOL_VERSION);
    const x = Math.floor(pa.pos.x), z = Math.floor(pa.pos.z), y = Math.floor(pa.pos.y) - 1;
    room.handle(pa.id, { t: 'break', x, y, z, seq: 1 });
    expect(room.world.getBlock(x, y, z)).toBe(Block.Air);
    expect(b.sent.some((m) => m.t === 'block' && m.x === x && m.y === y)).toBe(true);

    room.handle(pa.id, { t: 'break', x: x + 40, y, z, seq: 2 });
    expect(a.sent.some((m) => m.t === 'reject' && m.seq === 2)).toBe(true);
  });

  it('rejects placing items the player does not own', () => {
    const room = new Room('test', 123, 'verdania', undefined, clock);
    const a = fakeConn();
    const pa = room.join(a, 'A', PROTOCOL_VERSION)!;
    const x = Math.floor(pa.pos.x) + 1, z = Math.floor(pa.pos.z), y = Math.floor(pa.pos.y);
    room.handle(pa.id, { t: 'place', x, y, z, item: 'crystal_drill', seq: 5 });
    expect(a.sent.some((m) => m.t === 'reject' && m.seq === 5)).toBe(true);
  });

  it('corrects teleport attempts', () => {
    t = 0;
    const room = new Room('test', 123, 'verdania', undefined, clock);
    const a = fakeConn();
    const pa = room.join(a, 'A', PROTOCOL_VERSION)!;
    t = 100;
    room.handle(pa.id, { t: 'move', pos: { x: pa.pos.x + 500, y: pa.pos.y, z: pa.pos.z }, yaw: 0, pitch: 0, seq: 1 });
    expect(a.sent.some((m) => m.t === 'correct')).toBe(true);
  });

  it('rate-limits edit spam', () => {
    t = 0;
    const room = new Room('test', 123, 'verdania', undefined, clock);
    const a = fakeConn();
    const pa = room.join(a, 'A', PROTOCOL_VERSION)!;
    for (let i = 0; i < 30; i++) room.handle(pa.id, { t: 'break', x: 0, y: 200, z: 0, seq: i });
    expect(a.sent.filter((m) => m.t === 'reject' && m.reason === 'too fast').length).toBeGreaterThan(10);
  });

  it('persists edits and inventories through snapshots', () => {
    const room = new Room('test', 123, 'verdania', undefined, clock);
    const a = fakeConn();
    const pa = room.join(a, 'Keeper', PROTOCOL_VERSION)!;
    pa.inventory.add('star_crystal', 5);
    room.world.setBlock(Math.floor(pa.pos.x), 80, Math.floor(pa.pos.z), Block.Glass);
    room.leave(pa.id);
    const snap = room.snapshot();
    const room2 = new Room('test', 0, 'rubra', JSON.parse(JSON.stringify(snap)), clock);
    const p2 = room2.join(fakeConn(), 'Keeper', PROTOCOL_VERSION)!;
    expect(p2.inventory.count('star_crystal')).toBe(5);
    expect(room2.world.getBlock(Math.floor(pa.pos.x), 80, Math.floor(pa.pos.z))).toBe(Block.Glass);
    expect(room2.world.planet).toBe('verdania');
  });

  it('crafts server-side using the shared recipe rules', () => {
    const room = new Room('test', 123, 'verdania', undefined, clock);
    const a = fakeConn();
    const pa = room.join(a, 'Crafter', PROTOCOL_VERSION)!;
    pa.inventory.add('log', 1);
    room.handle(pa.id, { t: 'craft', recipe: 'planks', seq: 1 });
    expect(pa.inventory.count('planks')).toBe(36);
    room.handle(pa.id, { t: 'craft', recipe: 'iron_pick', seq: 2 });
    expect(a.sent.some((m) => m.t === 'reject' && m.seq === 2)).toBe(true);
  });

  it('sanitises names and junk messages', () => {
    expect(sanitizeName('<script>alert(1)</script>')).toBe('scriptalert1scri');
    expect(sanitizeName('')).toBe('Explorer');
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage('{"t":"admin"}')).toBeNull();
  });
});
