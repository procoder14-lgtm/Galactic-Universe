/**
 * Exosuits (original designs): each class has stats, a passive and three abilities.
 * All numbers live here so client prediction and server validation agree.
 */
export type SuitId = 'striker' | 'nightveil' | 'bulwark' | 'aegis';
export type AbilityId = 'dash' | 'veil' | 'barrier' | 'slam' | 'blink' | 'pulse' | 'restore';
export type SuitClass = 'Assault' | 'Stealth' | 'Tank' | 'Support';

export interface SuitDef {
  id: SuitId;
  name: string;
  role: SuitClass;
  description: string;
  /** Shield points (regenerate after a short delay; absorb damage before health). */
  shield: number;
  /** Fraction of health damage blocked (0..0.6). */
  armor: number;
  energy: number;
  /** Energy per second. */
  energyRegen: number;
  speed: number;
  /** Extra mid-air jumps. */
  airJumps: number;
  abilities: [AbilityId, AbilityId, AbilityId];
  passive: string;
  /** Default colours (primary, accent). */
  colors: [number, number];
  /** Unlock price (credits + materials). Striker is free. */
  unlock: { credits: number; items: Record<string, number> } | null;
}

export const SUITS: Record<SuitId, SuitDef> = {
  striker: {
    id: 'striker', name: 'Striker', role: 'Assault', description: 'Balanced front-line suit built to break enemy lines.',
    shield: 10, armor: 0.15, energy: 100, energyRegen: 4, speed: 1.08, airJumps: 1,
    abilities: ['dash', 'slam', 'pulse'], passive: '+15% weapon damage', colors: [0xd8dde8, 0xff7a3a], unlock: null,
  },
  nightveil: {
    id: 'nightveil', name: 'Nightveil', role: 'Stealth', description: 'Light, fast and hard to see. Hits hardest from the shadows.',
    shield: 6, armor: 0.05, energy: 120, energyRegen: 5, speed: 1.2, airJumps: 2,
    abilities: ['dash', 'veil', 'blink'], passive: '+60% melee damage while veiled', colors: [0x2a2f45, 0x9a7cff],
    unlock: { credits: 300, items: { rift_shard: 3, neuro_core: 2 } },
  },
  bulwark: {
    id: 'bulwark', name: 'Bulwark', role: 'Tank', description: 'Heavy plating and huge shields. Slow, but almost unstoppable.',
    shield: 18, armor: 0.4, energy: 80, energyRegen: 3, speed: 0.9, airJumps: 0,
    abilities: ['barrier', 'slam', 'pulse'], passive: 'Immune to knockback', colors: [0x6a7080, 0xffc040],
    unlock: { credits: 300, items: { plasteel: 8 } },
  },
  aegis: {
    id: 'aegis', name: 'Aegis', role: 'Support', description: 'Field medic suit that keeps itself and its squad in the fight.',
    shield: 12, armor: 0.2, energy: 110, energyRegen: 5, speed: 1.05, airJumps: 1,
    abilities: ['barrier', 'restore', 'blink'], passive: 'Shields recharge twice as fast', colors: [0xeef2f8, 0x40e0a0],
    unlock: { credits: 300, items: { neuro_core: 4 } },
  },
};

export const SUIT_LIST = Object.values(SUITS);

export interface AbilityDef {
  id: AbilityId;
  name: string;
  description: string;
  /** Per rank 1..3. */
  cost: [number, number, number];
  cooldown: [number, number, number];
  power: [number, number, number];
  /** Radius / range / duration (meaning depends on the ability). */
  extent: [number, number, number];
}

export const ABILITIES: Record<AbilityId, AbilityDef> = {
  dash: { id: 'dash', name: 'Phase Dash', description: 'Burst forward (works in mid-air). Brief invulnerability.', cost: [15, 12, 10], cooldown: [1.2, 1.0, 0.8], power: [22, 26, 30], extent: [0.18, 0.2, 0.22] },
  veil: { id: 'veil', name: 'Veil', description: 'Become invisible: enemies lose track of you.', cost: [40, 35, 30], cooldown: [15, 13, 11], power: [0, 0, 0], extent: [6, 8, 10] },
  barrier: { id: 'barrier', name: 'Barrier', description: 'Overcharge your shields.', cost: [35, 30, 25], cooldown: [12, 11, 10], power: [8, 12, 16], extent: [0, 0, 0] },
  slam: { id: 'slam', name: 'Seismic Slam', description: 'Crash down and send out a shockwave. From the air it hits harder.', cost: [30, 28, 25], cooldown: [6, 5, 4], power: [8, 12, 16], extent: [4, 5, 6] },
  blink: { id: 'blink', name: 'Blink', description: 'Teleport to where you are looking.', cost: [25, 22, 18], cooldown: [4, 3.5, 3], power: [0, 0, 0], extent: [12, 16, 20] },
  pulse: { id: 'pulse', name: 'Pulse Wave', description: 'Release a ring of energy that damages and knocks back everything nearby.', cost: [50, 45, 40], cooldown: [10, 9, 8], power: [14, 20, 26], extent: [6, 7, 8] },
  restore: { id: 'restore', name: 'Restore Field', description: 'Heal and recharge shields for you and nearby allies.', cost: [45, 40, 35], cooldown: [14, 12, 10], power: [6, 9, 12], extent: [8, 9, 10] },
};

// ───────────────────────── combat state ─────────────────────────

export interface CombatState {
  suit: SuitId;
  energy: number;
  shield: number;
  overshield: number;
  /** Seconds since last damage (shield regen waits 3 s). */
  sinceHit: number;
  cooldowns: Partial<Record<AbilityId, number>>;
  veilT: number;
  dashT: number;
}

export const newCombatState = (suit: SuitId = 'striker'): CombatState => ({
  suit, energy: SUITS[suit].energy, shield: SUITS[suit].shield, overshield: 0, sinceHit: 10, cooldowns: {}, veilT: 0, dashT: 0,
});

export function tickCombat(c: CombatState, dt: number): void {
  const s = SUITS[c.suit];
  c.energy = Math.min(s.energy, c.energy + s.energyRegen * dt);
  c.sinceHit += dt;
  if (c.sinceHit > 3) c.shield = Math.min(s.shield, c.shield + s.shield * (s.id === 'aegis' ? 0.5 : 0.25) * dt);
  c.overshield = Math.max(0, c.overshield - dt * 0.5);
  c.veilT = Math.max(0, c.veilT - dt);
  c.dashT = Math.max(0, c.dashT - dt);
  for (const k of Object.keys(c.cooldowns) as AbilityId[]) c.cooldowns[k] = Math.max(0, (c.cooldowns[k] ?? 0) - dt);
}

/**
 * Damage pipeline: invulnerable while dashing → overshield → shield → armour-reduced health.
 * Returns the health damage actually taken.
 */
export function absorbDamage(c: CombatState, dmg: number): number {
  if (dmg <= 0 || c.dashT > 0) return 0;
  c.sinceHit = 0;
  const o = Math.min(c.overshield, dmg); c.overshield -= o; dmg -= o;
  const sh = Math.min(c.shield, dmg); c.shield -= sh; dmg -= sh;
  return dmg * (1 - SUITS[c.suit].armor);
}

export type CastResult =
  | { ok: true; ability: AbilityId; rank: number; power: number; extent: number }
  | { ok: false; reason: string };

/** Validates energy & cooldown and pays the cost. Effects are applied by the caller (they need the world). */
export function castAbility(c: CombatState, slot: 0 | 1 | 2, ranks: Partial<Record<AbilityId, number>>): CastResult {
  const id = SUITS[c.suit].abilities[slot];
  const def = ABILITIES[id];
  const rank = Math.max(1, Math.min(3, ranks[id] ?? 1));
  const i = rank - 1;
  if ((c.cooldowns[id] ?? 0) > 0) return { ok: false, reason: 'cooldown' };
  if (c.energy < def.cost[i]) return { ok: false, reason: 'Not enough energy' };
  c.energy -= def.cost[i];
  c.cooldowns[id] = def.cooldown[i];
  if (id === 'veil') c.veilT = def.extent[i];
  if (id === 'dash') c.dashT = def.extent[i];
  if (id === 'barrier') { c.overshield = Math.min(40, c.overshield + def.power[i]); c.sinceHit = 10; }
  return { ok: true, ability: id, rank, power: def.power[i], extent: def.extent[i] };
}

/** Outgoing damage multiplier from the suit passive. */
export function damageMultiplier(c: CombatState, melee: boolean): number {
  if (c.suit === 'striker') return 1.15;
  if (c.suit === 'nightveil' && melee && c.veilT > 0) return 1.6;
  return 1;
}
