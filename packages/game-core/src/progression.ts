import { SUITS, type AbilityId, type SuitId } from './suits.js';
import type { Inventory } from './inventory.js';

/**
 * Player progression: Explorer Rank (XP levels), suit unlocks, ability ranks (bought with ability points),
 * weapon upgrades and suit customisation. Pure data + functions, saved in WorldSave v4.
 */
export interface Progression {
  xp: number;
  /** Explorer Rank (starts at 1). */
  rank: number;
  abilityPoints: number;
  suits: SuitId[];
  activeSuit: SuitId;
  abilityRanks: Partial<Record<AbilityId, number>>;
  weaponLevels: Record<string, number>;
  /** Per-suit colours + helmet style. */
  looks: Partial<Record<SuitId, { primary: number; accent: number; helmet: number }>>;
}

export const newProgression = (): Progression => ({
  xp: 0, rank: 1, abilityPoints: 0, suits: ['striker'], activeSuit: 'striker', abilityRanks: {}, weaponLevels: {}, looks: {},
});

export const xpForRank = (rank: number) => Math.round(100 * Math.pow(rank, 1.5));

export const XP_REWARDS: Record<string, number> = {
  grazer: 2, scuttler: 10, stalker: 20, drone: 15, brute: 30, warden: 250,
  vulpin: 4, glider: 3, trooper: 18, juggernaut: 60, sentinel: 10,
};

/** Adds XP, returns the number of ranks gained (each grants one ability point). */
export function addXp(p: Progression, amount: number): number {
  p.xp += Math.max(0, Math.round(amount));
  let gained = 0;
  while (p.rank < 50 && p.xp >= xpForRank(p.rank)) {
    p.xp -= xpForRank(p.rank);
    p.rank++;
    p.abilityPoints++;
    gained++;
  }
  return gained;
}

export function rankUpAbility(p: Progression, id: AbilityId): string | null {
  const cur = p.abilityRanks[id] ?? 1;
  if (cur >= 3) return 'Already at maximum rank';
  if (p.abilityPoints < cur) return `Needs ${cur} ability point${cur > 1 ? 's' : ''}`;
  p.abilityPoints -= cur;
  p.abilityRanks[id] = cur + 1;
  return null;
}

export function unlockSuit(p: Progression, id: SuitId, inv: Inventory, credits: { credits: number }): string | null {
  const s = SUITS[id];
  if (p.suits.includes(id)) return 'Already unlocked';
  if (!s.unlock) { p.suits.push(id); return null; }
  if (credits.credits < s.unlock.credits) return 'Not enough credits';
  for (const [item, n] of Object.entries(s.unlock.items)) if (inv.count(item) < n) return 'Missing materials';
  credits.credits -= s.unlock.credits;
  for (const [item, n] of Object.entries(s.unlock.items)) inv.remove(item, n);
  p.suits.push(id);
  return null;
}

export const MAX_WEAPON_LEVEL = 5;
export function weaponUpgradeCost(level: number) {
  return { credits: 60 * (level + 1), plasteel: level + 1, rift_shard: level >= 3 ? 1 : 0 };
}
export function upgradeWeapon(p: Progression, item: string, inv: Inventory, credits: { credits: number }): string | null {
  const lvl = p.weaponLevels[item] ?? 0;
  if (lvl >= MAX_WEAPON_LEVEL) return 'Fully upgraded';
  const c = weaponUpgradeCost(lvl);
  if (credits.credits < c.credits) return 'Not enough credits';
  if (inv.count('plasteel') < c.plasteel) return `Needs ${c.plasteel} Plasteel`;
  if (inv.count('rift_shard') < c.rift_shard) return 'Needs a Rift Shard';
  credits.credits -= c.credits;
  inv.remove('plasteel', c.plasteel);
  if (c.rift_shard) inv.remove('rift_shard', c.rift_shard);
  p.weaponLevels[item] = lvl + 1;
  return null;
}
export const weaponBonus = (p: Progression | null, item: string | null | undefined) => 1 + 0.15 * (item && p ? p.weaponLevels[item] ?? 0 : 0);

export function suitLook(p: Progression, id: SuitId = p.activeSuit) {
  const d = SUITS[id];
  return p.looks[id] ?? { primary: d.colors[0], accent: d.colors[1], helmet: 0 };
}

/** Rare loot table for enemy kills (deterministic when given a roll in [0,1)). */
export function rareDrop(kind: string, roll: number): { item: string; count: number } | null {
  const table: Record<string, [string, number, number][]> = {
    drone: [['neuro_core', 0.5, 1], ['energy_cell', 0.4, 2]],
    brute: [['plasteel', 0.7, 2], ['rift_shard', 0.08, 1]],
    stalker: [['neuro_core', 0.25, 1], ['rift_shard', 0.05, 1]],
    scuttler: [['plasteel', 0.15, 1]],
    warden: [['rift_shard', 1, 3]],
  };
  let acc = 0;
  for (const [item, p, n] of table[kind] ?? []) { acc += p; if (roll < acc) return { item, count: n }; }
  return null;
}
