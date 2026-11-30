import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Block, PROTOCOL_VERSION, type ServerMessage } from '@galactic/shared';
import { FileStore, PgStore, type Store } from './store.js';
import { Auth, hashPassword, verifyPassword } from './auth.js';
import { Room } from './room.js';

const pgUrl = process.env.TEST_DATABASE_URL;
const backends: [string, () => Store][] = [['file', () => new FileStore(mkdtempSync(join(tmpdir(), 'gu-')))]];
if (pgUrl) backends.push(['postgres', () => new PgStore(pgUrl)]);
else console.warn('TEST_DATABASE_URL not set — skipping PostgreSQL store tests');

const conn = () => { const sent: ServerMessage[] = []; return { sent, send: (m: ServerMessage) => sent.push(m), close: () => {} }; };
const uniq = () => Math.random().toString(36).slice(2, 8);

describe('password hashing', () => {
  it('verifies correct and rejects wrong passwords', async () => {
    const h = await hashPassword('correct horse');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('correct horse', h)).toBe(true);
    expect(await verifyPassword('wrong horse', h)).toBe(false);
  });
});

for (const [kind, make] of backends) {
  describe(`${kind} store`, () => {
    let store: Store;
    beforeAll(async () => { store = make(); await store.init(); await store.init(); /* idempotent */ });
    afterAll(async () => { await store.close(); });

    it('registers, logs in, verifies tokens and logs out', async () => {
      const auth = new Auth(store);
      const name = `Ace${uniq()}`;
      const reg = await auth.register(name, 'hunter2hunter2');
      expect('token' in reg).toBe(true);
      expect(await auth.register(name.toUpperCase(), 'whatever123')).toMatchObject({ error: 'That name is taken' });
      expect(await auth.login(name, 'wrongpassword')).toMatchObject({ error: 'Wrong name or password' });
      const login = await auth.login(name.toLowerCase(), 'hunter2hunter2');
      if (!('token' in login)) throw new Error('login failed');
      expect((await auth.verify(login.token))?.name).toBe(name);
      await auth.logout(login.token);
      expect(await auth.verify(login.token)).toBeNull();
      expect(await auth.register('x', 'short')).toHaveProperty('error');
    });

    it('friend requests become friendships when accepted', async () => {
      const a = (await store.createAccount(`A${uniq()}`, 'h'))!;
      const b = (await store.createAccount(`B${uniq()}`, 'h'))!;
      expect(await store.requestFriend(a.id, b.id)).toBe('outgoing');
      expect((await store.listFriends(b.id))[0]).toMatchObject({ id: a.id, status: 'incoming' });
      expect(await store.requestFriend(b.id, a.id)).toBe('friends');
      expect((await store.listFriends(a.id))[0]).toMatchObject({ name: b.name, status: 'friends' });
      await store.removeFriend(a.id, b.id);
      expect(await store.listFriends(a.id)).toEqual([]);
    });

    it('a room survives a server restart: edits, inventory and position', async () => {
      const roomName = `r${uniq()}`;
      const acc = (await store.createAccount(`Keeper${uniq()}`, 'h'))!;
      await store.createRoom(roomName, 4242, 'verdania');
      const rec = (await store.loadRoom(roomName))!;
      const room = new Room(roomName, rec.seed, rec.planet, rec);
      const p = room.join(conn(), 'ignored', PROTOCOL_VERSION, { accountId: acc.id, name: acc.name, record: null })!;
      expect(p.name).toBe(acc.name);
      const x = Math.floor(p.pos.x), z = Math.floor(p.pos.z), y = Math.floor(p.pos.y) - 1;
      room.handle(p.id, { t: 'break', x, y, z, seq: 1 });
      expect(room.world.getBlock(x, y, z)).toBe(Block.Air);
      p.inventory.add('star_crystal', 7);
      p.pos = { x: p.pos.x + 1, y: p.pos.y, z: p.pos.z };
      // write-through flush, then "crash" (drop the room without leave())
      const d = room.takeDirty();
      expect(d.chunks.length).toBeGreaterThan(0);
      await store.saveChunks(roomName, d.chunks);
      await store.savePlayers(roomName, d.players);

      // "restart": a brand-new store instance reading the same database
      const store2 = kind === 'postgres' ? new PgStore(pgUrl!) : store;
      if (store2 !== store) await store2.init();
      const rec2 = (await store2.loadRoom(roomName))!;
      const room2 = new Room(roomName, 0, 'umbra', rec2);
      expect(room2.world.planet).toBe('verdania');
      room2.world.ensureChunk(Math.floor(x / 16), Math.floor(z / 16));
      expect(room2.world.getBlock(x, y, z)).toBe(Block.Air);
      const saved = await store2.loadPlayer(roomName, acc.id);
      const p2 = room2.join(conn(), 'x', PROTOCOL_VERSION, { accountId: acc.id, name: acc.name, record: saved })!;
      expect(p2.inventory.count('star_crystal')).toBe(7);
      expect(p2.pos.x).toBeCloseTo(p.pos.x);
      if (store2 !== store) await store2.close();
    });

    it('account profiles (multiplayer progression) round-trip', async () => {
      const acc = (await store.createAccount(`Prof${uniq()}`, 'h'))!;
      expect(await store.loadProfile(acc.id)).toBeNull();
      const prof = { progression: { xp: 5, rank: 3, abilityPoints: 1, suits: ['striker'], activeSuit: 'striker', abilityRanks: { dash: 2 }, weaponLevels: { blaster: 2 }, looks: {} }, credits: 77 };
      await store.saveProfiles([[acc.id, prof as never]]);
      await store.saveProfiles([[acc.id, { ...prof, credits: 80 } as never]]);
      const got = await store.loadProfile(acc.id);
      expect(got?.credits).toBe(80);
      expect(got?.progression.abilityRanks).toEqual({ dash: 2 });
    });

        it('guests are labelled and cannot take an account name', () => {
      const room = new Room(`g${uniq()}`, 1, 'verdania');
      const g = room.join(conn(), 'Admin', PROTOCOL_VERSION)!;
      expect(g.name).toBe('Admin·guest');
      expect(g.accountId).toBeNull();
    });
  });
}

import { originAllowed, parseOrigins } from './auth.js';
describe('allowed origins', () => {
  it('tolerates trailing slashes, spaces and capitals in ALLOWED_ORIGINS', () => {
    const allowed = parseOrigins(' https://Galactic-Universe.vercel.app/ , https://other.pages.dev');
    expect(originAllowed(allowed, 'https://galactic-universe.vercel.app')).toBe(true);
    expect(originAllowed(allowed, 'https://other.pages.dev')).toBe(true);
    expect(originAllowed(allowed, 'https://evil.example')).toBe(false);
    expect(originAllowed(parseOrigins(''), 'https://anything')).toBe(true);
  });
});
