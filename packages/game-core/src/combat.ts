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

/**
 * Pellet directions for spread weapons: the first flies straight, the rest form a fixed ring
 * (deterministic, so client prediction and the server agree).
 */
export function pelletDirs(d: { x: number; y: number; z: number }, pellets: number, spread = 0.07): { x: number; y: number; z: number }[] {
  const len = Math.hypot(d.x, d.y, d.z) || 1;
  const f = { x: d.x / len, y: d.y / len, z: d.z / len };
  if (pellets <= 1) return [f];
  // Basis perpendicular to the aim.
  const up = Math.abs(f.y) > 0.95 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const r = { x: f.y * up.z - f.z * up.y, y: f.z * up.x - f.x * up.z, z: f.x * up.y - f.y * up.x };
  const rl = Math.hypot(r.x, r.y, r.z);
  r.x /= rl; r.y /= rl; r.z /= rl;
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const out = [f];
  for (let i = 1; i < pellets; i++) {
    const a = (i / (pellets - 1)) * Math.PI * 2;
    const cx = Math.cos(a) * spread, cy = Math.sin(a) * spread;
    const v = { x: f.x + r.x * cx + u.x * cy, y: f.y + r.y * cx + u.y * cy, z: f.z + r.z * cx + u.z * cy };
    const vl = Math.hypot(v.x, v.y, v.z);
    out.push({ x: v.x / vl, y: v.y / vl, z: v.z / vl });
  }
  return out;
}
