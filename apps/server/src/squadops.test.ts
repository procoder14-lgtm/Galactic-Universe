import { describe, expect, it } from 'vitest';
import { Block, PROTOCOL_VERSION, type ServerMessage } from '@galactic/shared';
import { Room } from './room.js';

const conn = () => { const sent: ServerMessage[] = []; return { sent, send: (m: ServerMessage) => sent.push(m), close: () => {} }; };
const seq = () => { let s = 9; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

function squad() {
  const room = new Room('ops', 777, 'verdania');
  (room.ops as unknown as { rng: () => number }).rng = seq();
  const ca = conn(), cb = conn();
  const a = room.join(ca, 'Ann', PROTOCOL_VERSION)!, b = room.join(cb, 'Ben', PROTOCOL_VERSION)!;
  return { room, a, b, ca, cb };
}
const goTo = (room: Room, p: { pos: { x: number; y: number; z: number } }, x: number, z: number) => {
  room.world.ensureChunk(Math.floor(x / 16), Math.floor(z / 16));
  p.pos = { x, y: room.world.surfaceY(Math.floor(x), Math.floor(z)) + 0.1, z };
};

describe('squad operations', () => {
  it('assault: one launch for the room, site stamped & broadcast, all members rewarded', () => {
    const { room, a, b, ca, cb } = squad();
    room.handle(a.id, { t: 'op_start', type: 'assault', difficulty: 1 });
    room.handle(b.id, { t: 'op_start', type: 'survival', difficulty: 1 }); // refused: one op per room
    expect(cb.sent.some((m) => m.t === 'chat' && /already running/.test(m.text))).toBe(true);
    const site = room.ops.op!.site;
    goTo(room, a, site.x + 30, site.z);
    room.tick(0.1);
    expect(room.ops.op!.status).toBe('active');
    expect(ca.sent.some((m) => m.t === 'blocks' && m.list.length > 100)).toBe(true);
    expect(cb.sent.some((m) => m.t === 'op' && m.op?.type === 'assault')).toBe(true);
    const credits = b.profile.credits;
    for (let i = 0; i < 20 && room.ops.op?.status === 'active'; i++) {
      for (const c of [...room.creatures.list]) if (c.ops) room.creatures.damage(c, 999, 0, 0);
      room.tick(0.1);
    }
    expect(room.ops.op!.status).toBe('success');
    expect(b.profile.credits).toBeGreaterThan(credits + 50); // squad mate paid too
    expect(b.inventory.count('plasteel')).toBeGreaterThan(0);
  });

  it('elite assault is a citadel siege: destroying all power cores wins', () => {
    const { room, a } = squad();
    room.handle(a.id, { t: 'op_start', type: 'assault', difficulty: 3 });
    const site = room.ops.op!.site;
    goTo(room, a, site.x + 35, site.z);
    room.tick(0.1);
    const cores = room.ops.op!.cores!;
    expect(cores.length).toBe(3);
    for (const c of cores) expect(room.world.getBlock(c.x, c.y, c.z)).toBe(Block.PowerCore);
    // Citadel is massive: tall dark-alloy walls far from the centre.
    expect(room.world.getBlock(Math.floor(site.x) + 20, room.ops.op!.site.y + 3, Math.floor(site.z) - 10)).toBe(Block.DarkAlloy);
    for (const c of cores) { room.world.setBlock(c.x, c.y, c.z, Block.Air); room.tick(0.1); }
    expect(room.ops.op!.status).toBe('success');
  });

  it('rescue: walk-in lab, a squad member frees the captive, escort to extraction', () => {
    const { room, a, b } = squad();
    room.handle(a.id, { t: 'op_start', type: 'rescue', difficulty: 1 });
    const op = room.ops.op!;
    goTo(room, b, op.site.x + 20, op.site.z);
    room.tick(0.1);
    const v = room.ops.view()!;
    expect(v.captive).not.toBeNull();
    expect(room.world.getBlock(Math.floor(op.site.x) - 11, op.site.y + 1, Math.floor(op.site.z) - 5)).toBe(Block.LabTile);
    room.handle(b.id, { t: 'op_interact' }); // too far away
    expect(op.captiveFreed).toBe(false);
    b.pos = { ...v.captive!, z: v.captive!.z + 2 };
    room.handle(b.id, { t: 'op_interact' });
    expect(op.status).toBe('extract');
    goTo(room, a, op.home.x, op.home.z);
    room.tick(0.1);
    expect(op.status).toBe('success');
  });

  it('only the launcher can abandon while present', () => {
    const { room, a, b } = squad();
    room.handle(a.id, { t: 'op_start', type: 'survival', difficulty: 1 });
    room.handle(b.id, { t: 'op_abandon' });
    expect(room.ops.op).not.toBeNull();
    room.handle(a.id, { t: 'op_abandon' });
    expect(room.ops.op).toBeNull();
  });
});
