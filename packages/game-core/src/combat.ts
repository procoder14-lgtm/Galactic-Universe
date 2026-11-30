import { itemDef } from '@galactic/shared';

/** Shared combat rules (client prediction + server validation use the same numbers). */
export const FIST_DAMAGE = 2;
export const MELEE_RANGE = 3.5;

export function meleeDamage(item: string | null | undefined): number {
  const d = item ? itemDef(item) : undefined;
  if (!d) return FIST_DAMAGE;
  if (d.kind === 'weapon' && !d.ammo) return d.damage ?? FIST_DAMAGE;
  if (d.kind === 'tool') return FIST_DAMAGE + (d.tier ?? 0) * 2;
  return FIST_DAMAGE;
}

export function meleeCooldown(item: string | null | undefined): number {
  const d = item ? itemDef(item) : undefined;
  return d?.kind === 'weapon' && !d.ammo ? d.cooldown ?? 0.45 : 0.45;
}

export function isRanged(item: string | null | undefined): boolean {
  const d = item ? itemDef(item) : undefined;
  return !!(d?.kind === 'weapon' && d.ammo);
}
