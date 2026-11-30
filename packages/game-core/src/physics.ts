import { PLAYER } from '@galactic/shared';

export interface Body {
  /** Feet-centre position. */
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  onGround: boolean;
}

export type SolidFn = (x: number, y: number, z: number) => boolean;

const EPS = 1e-4;

function overlaps(b: Body, solid: SolidFn, hw: number, h: number): boolean {
  const x0 = Math.floor(b.x - hw), x1 = Math.floor(b.x + hw - EPS);
  const y0 = Math.floor(b.y), y1 = Math.floor(b.y + h - EPS);
  const z0 = Math.floor(b.z - hw), z1 = Math.floor(b.z + hw - EPS);
  for (let y = y0; y <= y1; y++)
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) if (solid(x, y, z)) return true;
  return false;
}

/**
 * Axis-separated AABB vs voxel collision. Moves are sub-stepped so no step exceeds 0.45 blocks,
 * which prevents tunnelling even at low frame rates (30 FPS target on iPad).
 * Returns the vertical speed at impact when landing (for fall damage), else 0.
 */
export function moveBody(
  b: Body,
  dt: number,
  solid: SolidFn,
  opts: { width?: number; height?: number; stepUp?: boolean } = {},
): number {
  const hw = (opts.width ?? PLAYER.width) / 2;
  const h = opts.height ?? PLAYER.height;
  const maxDelta = Math.max(Math.abs(b.vx), Math.abs(b.vy), Math.abs(b.vz)) * dt;
  const steps = Math.max(1, Math.ceil(maxDelta / 0.45));
  const sdt = dt / steps;
  let impact = 0;
  b.onGround = false;
  for (let s = 0; s < steps; s++) {
    // Y first so ground contact is known before horizontal moves.
    b.y += b.vy * sdt;
    if (overlaps(b, solid, hw, h)) {
      if (b.vy < 0) {
        b.y = Math.floor(b.y) + 1;
        if (b.vy < impact) impact = b.vy;
        b.onGround = true;
      } else {
        b.y = Math.floor(b.y + h) - h - EPS;
      }
      b.vy = 0;
    }
    for (const axis of ['x', 'z'] as const) {
      const v = axis === 'x' ? b.vx : b.vz;
      if (v === 0) continue;
      const before = b[axis];
      b[axis] += v * sdt;
      if (overlaps(b, solid, hw, h)) {
        // Try auto step-up of one block (helps touch controls a lot).
        if (opts.stepUp && b.onGround) {
          const oy = b.y;
          b.y = Math.floor(b.y) + 1;
          if (!overlaps(b, solid, hw, h)) continue;
          b.y = oy;
        }
        if (v > 0) b[axis] = Math.floor(b[axis] + hw) - hw - EPS;
        else b[axis] = Math.floor(b[axis] - hw) + 1 + hw + EPS;
        if (overlaps(b, solid, hw, h)) b[axis] = before;
        if (axis === 'x') b.vx = 0;
        else b.vz = 0;
      }
    }
  }
  // Ground probe for standing still.
  if (!b.onGround && b.vy <= 0) {
    b.y -= 0.01;
    b.onGround = overlaps(b, solid, hw, h);
    b.y += 0.01;
  }
  return impact;
}

/** Fall damage from landing speed (blocks/s). ~3.5 blocks of free fall is safe. */
export function fallDamage(impactVy: number, gravityScale = 1): number {
  const speed = -impactVy / Math.sqrt(gravityScale);
  const safe = 13.5;
  return speed > safe ? Math.ceil((speed - safe) * 0.9) : 0;
}

export function aabbIntersectsBlock(
  px: number, py: number, pz: number, bx: number, by: number, bz: number,
  width = PLAYER.width, height = PLAYER.height,
): boolean {
  const hw = width / 2;
  return px + hw > bx && px - hw < bx + 1 && py + height > by && py < by + 1 && pz + hw > bz && pz - hw < bz + 1;
}
