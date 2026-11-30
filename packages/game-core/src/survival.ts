import { blockDef, itemDef } from '@galactic/shared';

export type GameMode = 'survival' | 'creative';

export interface Vitals {
  health: number; // 0..20
  hunger: number; // 0..20
  stamina: number; // 0..100
}

export const newVitals = (): Vitals => ({ health: 20, hunger: 20, stamina: 100 });

export interface VitalsInput {
  sprinting: boolean;
  moving: boolean;
}

/**
 * Advances survival stats. Hunger drains slowly (faster when sprinting); a full stomach
 * regenerates health, an empty one hurts. Stamina gates sprinting.
 */
export function tickVitals(v: Vitals, dt: number, input: VitalsInput, acc: { regen: number; starve: number }): void {
  const drain = input.sprinting ? 0.06 : input.moving ? 0.02 : 0.01;
  v.hunger = Math.max(0, v.hunger - drain * dt);
  if (input.sprinting) v.stamina = Math.max(0, v.stamina - 18 * dt);
  else v.stamina = Math.min(100, v.stamina + (v.hunger > 4 ? 14 : 5) * dt);

  if (v.hunger >= 16 && v.health < 20) {
    acc.regen += dt;
    if (acc.regen >= 3) { acc.regen = 0; v.health = Math.min(20, v.health + 1); v.hunger = Math.max(0, v.hunger - 0.5); }
  } else acc.regen = 0;

  if (v.hunger <= 0) {
    acc.starve += dt;
    if (acc.starve >= 4) { acc.starve = 0; v.health = Math.max(0, v.health - 1); }
  } else acc.starve = 0;
}

export function eat(v: Vitals, item: string): boolean {
  const def = itemDef(item);
  if (!def?.food || v.hunger >= 20) return false;
  v.hunger = Math.min(20, v.hunger + def.food);
  return true;
}

/** Seconds needed to break a block with the given held item. */
export function breakTime(block: number, heldItem: string | undefined, mode: GameMode): number {
  if (mode === 'creative') return 0;
  const def = blockDef(block);
  if (!Number.isFinite(def.hardness)) return Infinity;
  const tool = heldItem ? itemDef(heldItem) : undefined;
  const speed = tool?.kind === 'tool' ? (tool.mineSpeed ?? 1) : 1;
  return def.hardness / speed;
}
