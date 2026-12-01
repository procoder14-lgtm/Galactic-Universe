/**
 * Creature catalogue: every mob, critter and droid, with its stats, role (which brain it uses),
 * possible personalities and when it is active. Shared by the client sim, the server and the renderer.
 * All designs are original.
 */
export type CreatureKind =
  | 'grazer' | 'scuttler' | 'stalker' | 'warden' | 'drone' | 'brute' | 'vulpin'
  | 'rollo' | 'tinker' | 'sentry'
  | 'trooper' | 'juggernaut' | 'sentinel' | 'glider' | 'medic' | 'porter'
  | 'minnow' | 'glowfin' | 'snapper' | 'hopper' | 'shellback';

/** Network order — append only (indices are sent over the wire). */
export const CREATURE_KINDS: CreatureKind[] = [
  'grazer', 'scuttler', 'stalker', 'warden', 'drone', 'brute', 'vulpin', 'rollo', 'tinker', 'sentry',
  'trooper', 'juggernaut', 'sentinel', 'glider', 'medic', 'porter',
  'minnow', 'glowfin', 'snapper', 'hopper', 'shellback',
];
/** Creatures that live in water (they swim, school and never leave it). */
export const AQUATIC_KINDS = new Set<CreatureKind>(['minnow', 'glowfin', 'snapper']);

/** Companion droids (crafted, never wild). */
export const DROID_KINDS: CreatureKind[] = ['rollo', 'tinker', 'sentry', 'medic', 'porter'];
/** Every mechanical kind (sparks instead of blood, servo sounds, no sleep). */
export const MACHINE_KINDS = new Set<CreatureKind>(['drone', 'rollo', 'tinker', 'sentry', 'trooper', 'juggernaut', 'sentinel', 'medic', 'porter']);
/** Wild creatures that can be tamed, and the food that wins them over. */
export const TAME_FOOD: Partial<Record<CreatureKind, string[]>> = { grazer: ['wheat'], vulpin: ['raw_meat', 'cooked_meat'] };

/** Which brain a kind uses. */
export type Role =
  | 'herd'       // grazing herd animal: eats, sleeps at night, flees as a group
  | 'critter'    // small wild animal: curious or shy, quick to bolt
  | 'flyer'      // flocking flyer
  | 'melee'      // hostile melee hunter
  | 'charger'    // telegraphed charge
  | 'boss'
  | 'gunship'    // flying hostile drone
  | 'gunner'     // hostile combat droid with a blaster
  | 'heavy'      // heavy battle droid: shielded front, burst fire, stomp
  | 'guard'      // settlement security droid: patrols, defends, neutral to players
  | 'swimmer'    // fish: schools in water, darts away from players (or bites, if a predator)
  | 'companion';

export type Temper = 'curious' | 'shy' | 'aggressive' | 'territorial' | 'friendly' | 'loyal' | 'cautious' | 'brave';

export interface CreatureSpec {
  health: number; speed: number; w: number; h: number; hostile: boolean;
  damage: number; sight: number; drop: string; dropCount: number;
  role: Role;
  /** Possible personalities (one is picked per individual). */
  tempers: Temper[];
  activity: 'day' | 'night' | 'any';
  flying?: boolean;
  /** Damage multiplier for hits from the front (shielded droids). */
  frontArmor?: number;
  /** How many spawn together. */
  group?: [number, number];
  /** Number of colour variants the renderer knows (variant 0 is common; the last one is the rare one). */
  variants?: number;
}

export const CREATURE_SPEC: Record<CreatureKind, CreatureSpec> = {
  grazer: { health: 8, speed: 1.6, w: 0.9, h: 1.1, hostile: false, damage: 0, sight: 8, drop: 'raw_meat', dropCount: 2, role: 'herd', tempers: ['shy', 'curious', 'friendly'], activity: 'day', group: [2, 4], variants: 4 },
  scuttler: { health: 10, speed: 3.2, w: 0.8, h: 0.7, hostile: true, damage: 2, sight: 16, drop: 'star_crystal', dropCount: 1, role: 'melee', tempers: ['territorial', 'aggressive'], activity: 'any', group: [1, 3], variants: 3 },
  /** Night hunter: tougher, smarter, hunts in packs, sidesteps when hit. */
  stalker: { health: 18, speed: 3.6, w: 0.7, h: 1.9, hostile: true, damage: 3, sight: 22, drop: 'energy_cell', dropCount: 2, role: 'melee', tempers: ['aggressive', 'cautious'], activity: 'night', group: [1, 2], variants: 2 },
  /** Boss: slow, heavily armoured crystalline guardian. */
  warden: { health: 90, speed: 2.1, w: 1.6, h: 2.6, hostile: true, damage: 5, sight: 30, drop: 'star_crystal', dropCount: 8, role: 'boss', tempers: ['aggressive'], activity: 'any' },
  /** Flying gunship drone: keeps its distance, strafes, fires energy bolts. */
  drone: { health: 12, speed: 4.5, w: 0.8, h: 0.6, hostile: true, damage: 2, sight: 26, drop: 'energy_cell', dropCount: 1, role: 'gunship', tempers: ['aggressive'], activity: 'night', variants: 2 },
  /** Armoured charger: telegraphs, then rushes in a straight line; stunned if it hits a wall. */
  brute: { health: 40, speed: 2.2, w: 1.2, h: 2.2, hostile: true, damage: 5, sight: 18, drop: 'plasteel', dropCount: 2, role: 'charger', tempers: ['aggressive', 'territorial'], activity: 'night', variants: 2 },
  /** Small fox-like critter: shy or curious in the wild, a loyal fighter once tamed with meat. */
  vulpin: { health: 12, speed: 3.4, w: 0.6, h: 0.8, hostile: false, damage: 3, sight: 10, drop: 'raw_meat', dropCount: 1, role: 'critter', tempers: ['curious', 'shy', 'friendly'], activity: 'any', variants: 3 },
  /** Rolling scout droid: fast, ranges ahead to scout, rams enemies. */
  rollo: { health: 30, speed: 4.6, w: 0.6, h: 0.9, hostile: false, damage: 3, sight: 20, drop: 'metal_plate', dropCount: 2, role: 'companion', tempers: ['curious'], activity: 'any' },
  /** Repair droid: mends its owner and repairs other droids. */
  tinker: { health: 40, speed: 3.2, w: 0.8, h: 1.1, hostile: false, damage: 0, sight: 10, drop: 'metal_plate', dropCount: 3, role: 'companion', tempers: ['loyal'], activity: 'any' },
  /** Hover security sentry: zaps enemies from range. */
  sentry: { health: 25, speed: 4, w: 0.7, h: 1.4, hostile: false, damage: 4, sight: 16, drop: 'energy_cell', dropCount: 2, role: 'companion', tempers: ['brave'], activity: 'any', flying: true },
  /** Hostile combat droid: patrols in squads, keeps range, aims, fires blaster bolts, rolls aside when hit. */
  trooper: { health: 16, speed: 3.0, w: 0.7, h: 1.85, hostile: true, damage: 2, sight: 24, drop: 'energy_cell', dropCount: 2, role: 'gunner', tempers: ['aggressive', 'cautious'], activity: 'any', group: [2, 3], variants: 2 },
  /** Heavy battle droid: slow, frontal shield, 3-shot bursts, stomps anyone who gets close. */
  juggernaut: { health: 70, speed: 1.5, w: 1.4, h: 2.6, hostile: true, damage: 3, sight: 22, drop: 'plasteel', dropCount: 4, role: 'heavy', tempers: ['aggressive'], activity: 'any', frontArmor: 0.35 },
  /** Settlement security droid: patrols villages, fights hostiles, only turns on players who attack it. */
  sentinel: { health: 45, speed: 2.6, w: 0.8, h: 2.0, hostile: false, damage: 3, sight: 16, drop: 'metal_plate', dropCount: 3, role: 'guard', tempers: ['loyal'], activity: 'any' },
  /** Gentle flying manta: drifts in flocks by day, climbs away when frightened. */
  glider: { health: 6, speed: 3.0, w: 1.1, h: 0.5, hostile: false, damage: 0, sight: 12, drop: 'plant_fiber', dropCount: 2, role: 'flyer', tempers: ['shy', 'curious'], activity: 'day', flying: true, group: [3, 5], variants: 3 },
  /** Medical droid: hovers beside you, heals you and your companions. */
  medic: { health: 30, speed: 3.6, w: 0.6, h: 1.2, hostile: false, damage: 0, sight: 12, drop: 'metal_plate', dropCount: 2, role: 'companion', tempers: ['friendly'], activity: 'any', flying: true },
  /** Worker droid: harvests ripe crops near you and replants them. */
  /** Small schooling fish in lakes and seas: dart away together when you come close. */
  minnow: { health: 3, speed: 2.6, w: 0.45, h: 0.3, hostile: false, damage: 0, sight: 8, drop: 'raw_fish', dropCount: 1, role: 'swimmer', tempers: ['shy'], activity: 'any', group: [4, 7], variants: 4 },
  /** Bioluminescent fish that rise to the shallows at night. */
  glowfin: { health: 4, speed: 2.2, w: 0.55, h: 0.35, hostile: false, damage: 0, sight: 8, drop: 'raw_fish', dropCount: 2, role: 'swimmer', tempers: ['curious', 'shy'], activity: 'night', group: [2, 4], variants: 3 },
  /** Toothy predator fish: lurks in deep water and bites swimmers. */
  snapper: { health: 10, speed: 3.4, w: 0.8, h: 0.5, hostile: true, damage: 2, sight: 10, drop: 'raw_fish', dropCount: 3, role: 'swimmer', tempers: ['aggressive', 'territorial'], activity: 'any', group: [1, 2], variants: 2 },
  /** Long-eared hopping critter: very shy, bounds away in big leaps. */
  hopper: { health: 5, speed: 3.8, w: 0.5, h: 0.6, hostile: false, damage: 0, sight: 10, drop: 'raw_meat', dropCount: 1, role: 'critter', tempers: ['shy', 'curious'], activity: 'day', group: [2, 3], variants: 3 },
  /** Slow armoured grazer with a mossy shell: tough, calm, wanders in pairs. */
  shellback: { health: 24, speed: 0.9, w: 1.1, h: 0.9, hostile: false, damage: 0, sight: 6, drop: 'raw_meat', dropCount: 3, role: 'herd', tempers: ['friendly', 'curious'], activity: 'day', group: [1, 2], variants: 2 },
  porter: { health: 45, speed: 2.8, w: 0.9, h: 1.3, hostile: false, damage: 0, sight: 10, drop: 'metal_plate', dropCount: 3, role: 'companion', tempers: ['loyal'], activity: 'any' },
};

/** What spawns where (per planet), by day and by night. Weights; 'herd'/'group' sizes come from the spec. */
export const SPAWN_TABLE: Record<string, { day: [CreatureKind, number][]; night: [CreatureKind, number][] }> = {
  verdania: { day: [['grazer', 55], ['vulpin', 20], ['glider', 18], ['trooper', 4], ['hopper', 16], ['shellback', 8]], night: [['scuttler', 25], ['stalker', 28], ['drone', 15], ['brute', 8], ['trooper', 10], ['vulpin', 14]] },
  glacius: { day: [['grazer', 60], ['vulpin', 30], ['hopper', 15]], night: [['stalker', 35], ['drone', 20], ['brute', 10], ['scuttler', 20], ['vulpin', 15]] },
  rubra: { day: [['scuttler', 55], ['glider', 20], ['trooper', 12], ['juggernaut', 3]], night: [['scuttler', 30], ['stalker', 25], ['drone', 20], ['brute', 12], ['juggernaut', 5]] },
  umbra: { day: [['scuttler', 35], ['glider', 45], ['vulpin', 10]], night: [['stalker', 35], ['scuttler', 30], ['drone', 25], ['glider', 10]] },
  // (fish spawn separately, in water: see AQUATIC_TABLE)
  pyra: { day: [['scuttler', 45], ['trooper', 20], ['drone', 15], ['juggernaut', 5]], night: [['stalker', 30], ['brute', 20], ['drone', 25], ['juggernaut', 8], ['scuttler', 20]] },
  thalassa: { day: [['grazer', 45], ['glider', 35], ['vulpin', 20], ['shellback', 20], ['hopper', 10]], night: [['scuttler', 30], ['stalker', 25], ['drone', 15], ['vulpin', 15]] },
  helios: { day: [], night: [] },
};
/** Fish per planet (only planets whose seas are water). */
export const AQUATIC_TABLE: Record<string, { day: [CreatureKind, number][]; night: [CreatureKind, number][] }> = {
  verdania: { day: [['minnow', 80], ['snapper', 12]], night: [['glowfin', 55], ['minnow', 25], ['snapper', 15]] },
  thalassa: { day: [['minnow', 70], ['snapper', 20]], night: [['glowfin', 60], ['minnow', 20], ['snapper', 20]] },
};

/** Planet-specific variant for a kind (e.g. shaggy white grazers on Glacius); rare variant chance handled by the sim. */
export function planetVariant(kind: CreatureKind, planet: string): number {
  if (planet === 'glacius' && (kind === 'grazer' || kind === 'vulpin' || kind === 'hopper')) return 1;
  if (planet === 'thalassa' && (kind === 'minnow' || kind === 'shellback')) return 1;
  if ((planet === 'rubra' || planet === 'pyra') && (kind === 'glider' || kind === 'scuttler')) return 1;
  if (planet === 'umbra' && (kind === 'glider' || kind === 'scuttler')) return 2;
  return 0;
}
