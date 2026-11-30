import { itemDef } from '@galactic/shared';
import { Inventory } from './inventory.js';

/**
 * Data-driven missions. Progress is event-driven (kill/craft/mine/harvest/place) except 'collect',
 * which is checked against the inventory when handing in. Pure logic — used by the UI and tests.
 */
export type ObjectiveType = 'collect' | 'craft' | 'kill' | 'mine' | 'harvest' | 'place';
export interface Objective { type: ObjectiveType; id: string; count: number; label: string }
export interface MissionDef {
  id: string;
  title: string;
  brief: string;
  objectives: Objective[];
  reward: { credits: number; items?: { item: string; count: number }[] };
  /** Missions that must be completed first. */
  requires?: string[];
  /** Spawns a boss creature when accepted (single-player). */
  boss?: 'warden';
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'first_steps', title: 'First Steps', brief: 'Vex needs proof you can survive out here. Gather timber and build a Crafting Table — the first step to a Fabricator.',
    objectives: [
      { type: 'collect', id: 'log', count: 4, label: 'Collect 4 Logs' },
      { type: 'craft', id: 'workbench', count: 1, label: 'Craft a Crafting Table (4 planks)' },
    ],
    reward: { credits: 40, items: [{ item: 'bread', count: 3 }] },
  },
  {
    id: 'prospector', title: 'Prospector', brief: 'The outpost runs on ore. Dig deep and bring back coal and iron.',
    requires: ['first_steps'],
    objectives: [
      { type: 'mine', id: 'stone', count: 20, label: 'Mine 20 stone' },
      { type: 'collect', id: 'coal', count: 5, label: 'Deliver 5 Coal' },
      { type: 'collect', id: 'iron_ore', count: 3, label: 'Deliver 3 Iron Ore' },
    ],
    reward: { credits: 90, items: [{ item: 'stone_pick', count: 1 }] },
  },
  {
    id: 'green_thumb', title: 'Green Thumb', brief: 'Rations are running low. Start a farm and bake some bread.',
    requires: ['first_steps'],
    objectives: [
      { type: 'harvest', id: 'wheat', count: 3, label: 'Harvest 3 ripe Wheat' },
      { type: 'craft', id: 'bread', count: 1, label: 'Bake 1 Bread' },
    ],
    reward: { credits: 60, items: [{ item: 'seeds', count: 6 }] },
  },
  {
    id: 'night_watch', title: 'Night Watch', brief: 'Something hunts the outpost after dark. Arm yourself and thin their numbers.',
    requires: ['prospector'],
    objectives: [
      { type: 'craft', id: 'energy_blade', count: 1, label: 'Craft an Energy Blade' },
      { type: 'kill', id: 'scuttler', count: 3, label: 'Defeat 3 Scuttlers' },
    ],
    reward: { credits: 150, items: [{ item: 'energy_cell', count: 8 }] },
  },
  {
    id: 'crystal_warden', title: 'The Crystal Warden', brief: 'A crystalline guardian has woken near the outpost. Bring it down.',
    requires: ['night_watch'],
    boss: 'warden',
    objectives: [{ type: 'kill', id: 'warden', count: 1, label: 'Defeat the Crystal Warden' }],
    reward: { credits: 400, items: [{ item: 'star_crystal', count: 10 }] },
  },
  {
    id: 'ship_builder', title: 'Wings of Metal', brief: 'Vex has salvaged a hull. Bring parts and you can fly to the stars.',
    requires: ['prospector'],
    objectives: [
      { type: 'collect', id: 'metal_plate', count: 8, label: 'Deliver 8 Metal Plates' },
      { type: 'collect', id: 'energy_cell', count: 4, label: 'Deliver 4 Energy Cells' },
    ],
    reward: { credits: 100, items: [{ item: 'starship', count: 1 }] },
  },
];

export interface ActiveMission { id: string; progress: number[] }
export interface MissionState { active: ActiveMission[]; completed: string[]; credits: number }

export const newMissionState = (): MissionState => ({ active: [], completed: [], credits: 0 });

export const missionDef = (id: string) => MISSIONS.find((m) => m.id === id);

export function availableMissions(s: MissionState): MissionDef[] {
  return MISSIONS.filter((m) => !s.completed.includes(m.id) && !s.active.some((a) => a.id === m.id)
    && (m.requires ?? []).every((r) => s.completed.includes(r)));
}

export function acceptMission(s: MissionState, id: string): boolean {
  const def = missionDef(id);
  if (!def || !availableMissions(s).includes(def) || s.active.length >= 3) return false;
  s.active.push({ id, progress: def.objectives.map(() => 0) });
  return true;
}

/** Feed a gameplay event. Returns ids of missions whose progress changed. */
export function missionEvent(s: MissionState, type: ObjectiveType, id: string, count = 1): string[] {
  const changed: string[] = [];
  for (const a of s.active) {
    const def = missionDef(a.id);
    def?.objectives.forEach((o, i) => {
      if (o.type === type && o.id === id && a.progress[i] < o.count) {
        a.progress[i] = Math.min(o.count, a.progress[i] + count);
        changed.push(a.id);
      }
    });
  }
  return changed;
}

export function objectiveProgress(a: ActiveMission, inv: Inventory): number[] {
  const def = missionDef(a.id);
  if (!def) return [];
  return def.objectives.map((o, i) => (o.type === 'collect' ? Math.min(o.count, inv.count(o.id)) : a.progress[i]));
}

export function canComplete(s: MissionState, id: string, inv: Inventory): boolean {
  const a = s.active.find((x) => x.id === id);
  const def = missionDef(id);
  if (!a || !def) return false;
  const prog = objectiveProgress(a, inv);
  return def.objectives.every((o, i) => prog[i] >= o.count);
}

/** Hands in collected items and pays rewards. All-or-nothing: refuses if rewards would not fit. */
export function completeMission(s: MissionState, id: string, inv: Inventory): boolean | 'full' {
  if (!canComplete(s, id, inv)) return false;
  const def = missionDef(id)!;
  // Dry run on a copy so a full inventory never loses items.
  const trial = new Inventory(inv.slots.length);
  trial.load(inv.snapshot());
  for (const o of def.objectives) if (o.type === 'collect') trial.remove(o.id, o.count);
  for (const r of def.reward.items ?? []) if (trial.add(r.item, r.count) > 0) return 'full';
  for (const o of def.objectives) if (o.type === 'collect') inv.remove(o.id, o.count);
  for (const r of def.reward.items ?? []) inv.add(r.item, r.count);
  s.credits += def.reward.credits;
  s.active = s.active.filter((a) => a.id !== id);
  s.completed.push(id);
  return true;
}

// ───────────────────────── NPC trader ─────────────────────────

/** Credits per item: what the trader pays (sell) and charges (buy). */
export const TRADE_PRICES: Record<string, { buy?: number; sell?: number }> = {
  log: { sell: 2, buy: 5 }, cobble: { sell: 1, buy: 3 }, coal: { sell: 4, buy: 9 }, iron_ore: { sell: 7, buy: 15 },
  iron_ingot: { sell: 12, buy: 25 }, star_crystal: { sell: 20, buy: 45 }, wheat: { sell: 3, buy: 6 }, seeds: { buy: 4 },
  bread: { sell: 5, buy: 10 }, ration: { sell: 10, buy: 20 }, energy_cell: { sell: 8, buy: 16 }, glass: { buy: 6 },
  metal_plate: { sell: 6, buy: 14 }, lamp: { buy: 30 }, hoe: { buy: 20 }, stone_pick: { buy: 25 },
};

export function buyItem(s: MissionState, inv: Inventory, item: string, count = 1): string | null {
  const price = TRADE_PRICES[item]?.buy;
  if (price === undefined || !itemDef(item)) return 'Not for sale';
  if (s.credits < price * count) return 'Not enough credits';
  const left = inv.add(item, count);
  if (left > 0) { inv.remove(item, count - left); return 'Inventory full'; }
  s.credits -= price * count;
  return null;
}

export function sellItem(s: MissionState, inv: Inventory, item: string, count = 1): string | null {
  const price = TRADE_PRICES[item]?.sell;
  if (price === undefined) return 'Vex is not buying that';
  if (!inv.remove(item, count)) return 'You do not have that';
  s.credits += price * count;
  return null;
}
