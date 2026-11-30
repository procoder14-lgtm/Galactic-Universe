import { describe, expect, it } from 'vitest';
import { Block } from '@galactic/shared';
import { Inventory } from './inventory.js';
import {
  acceptMission, availableMissions, buyItem, canComplete, completeMission, missionEvent, newMissionState, sellItem,
} from './missions.js';
import { migrateSave } from './save.js';
import { World } from './world.js';
import { buildOutpost } from './outpost.js';

describe('missions', () => {
  it('unlock in order, track events, hand in items and pay rewards', () => {
    const s = newMissionState();
    const inv = new Inventory();
    expect(availableMissions(s).map((m) => m.id)).toEqual(['first_steps']);
    expect(acceptMission(s, 'prospector')).toBe(false); // locked
    expect(acceptMission(s, 'first_steps')).toBe(true);
    inv.add('log', 5);
    expect(canComplete(s, 'first_steps', inv)).toBe(false);
    missionEvent(s, 'craft', 'crafting_table');
    expect(canComplete(s, 'first_steps', inv)).toBe(true);
    expect(completeMission(s, 'first_steps', inv)).toBe(true);
    expect(inv.count('log')).toBe(1);
    expect(inv.count('bread')).toBe(3);
    expect(s.credits).toBe(40);
    expect(availableMissions(s).map((m) => m.id)).toEqual(['prospector', 'green_thumb']);
  });

  it('refuses to complete when rewards would not fit (nothing is lost)', () => {
    const tight = new Inventory(1);
    const s2 = newMissionState();
    acceptMission(s2, 'first_steps');
    missionEvent(s2, 'craft', 'crafting_table');
    tight.slots[0] = { item: 'log', count: 64 };
    expect(completeMission(s2, 'first_steps', tight)).toBe('full');
    expect(tight.count('log')).toBe(64);
    expect(s2.credits).toBe(0);
  });

  it('trader buys and sells with credits', () => {
    const s = newMissionState();
    const inv = new Inventory();
    inv.add('coal', 3);
    expect(sellItem(s, inv, 'coal', 3)).toBeNull();
    expect(s.credits).toBe(12);
    expect(buyItem(s, inv, 'lamp')).toBe('Not enough credits');
    expect(buyItem(s, inv, 'seeds', 2)).toBeNull();
    expect(s.credits).toBe(4);
    expect(inv.count('seeds')).toBe(2);
    expect(sellItem(s, inv, 'coal')).toBe('You do not have that');
  });
});

describe('save v3 + outpost', () => {
  it('migrates v2 saves to v3 without touching edits', () => {
    const v2 = {
      version: 2, id: 'w', name: 'n', seed: 1, planet: 'rubra', mode: 'survival', createdAt: 1, updatedAt: 1, playTime: 5,
      player: { pos: [1, 2, 3], yaw: 0, pitch: 0, vitals: { health: 20, hunger: 20, stamina: 100 }, inventory: [], selected: 0 },
      edits: { '0,0': [1, 2] }, crops: {},
    };
    const s = migrateSave(v2);
    expect(s.version).toBe(4);
    expect(s.edits).toEqual({ '0,0': [1, 2] });
    expect(s.otherPlanets).toEqual({});
    expect(s.outpostBuilt).toBe(true);
  });

  it('builds an outpost with a Fabricator and lamps', () => {
    const w = new World(3, 'verdania');
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.ensureChunk(x, z);
    const npc = buildOutpost(w, 4, 4);
    expect(w.getBlock(6, npc.y, 2)).toBe(Block.CraftingTable);
    expect(w.getBlock(0, npc.y + 1, 0)).toBe(Block.Lamp);
    expect(w.getBlock(4, npc.y, 4)).toBe(Block.Air);
    expect(w.getBlock(4, npc.y - 1, 4)).not.toBe(Block.Air);
  });
});
