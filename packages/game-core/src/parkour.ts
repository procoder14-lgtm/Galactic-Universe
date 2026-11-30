import { PLAYER } from '@galactic/shared';
import type { Body, SolidFn } from './physics.js';

/**
 * Pure helpers for parkour movement (wall-run, climb/mantle, blink). The client's movement
 * controller uses these; they are unit-tested without a browser.
 */
export interface ParkourState {
  airJumpsUsed: number;
  airDashUsed: boolean;
  /** -1 = wall on the left, 1 = on the right, 0 = none. */
  wallSide: -1 | 0 | 1;
  wallRunT: number;
  slideT: number;
  climbT: number;
}

export const newParkour = (): ParkourState => ({ airJumpsUsed: 0, airDashUsed: false, wallSide: 0, wallRunT: 0, slideT: 0, climbT: 0 });

/** Which side (relative to facing `yaw`) has a wall right next to the body at chest height. */
export function sideWall(b: Body, yaw: number, solid: SolidFn): -1 | 0 | 1 {
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const reach = PLAYER.width / 2 + 0.25;
  for (const side of [1, -1] as const) {
    const x = Math.floor(b.x + rx * reach * side), z = Math.floor(b.z + rz * reach * side);
    if (solid(x, Math.floor(b.y + 0.6), z) && solid(x, Math.floor(b.y + 1.3), z)) return side;
  }
  return 0;
}

/** Is there a wall directly ahead (for climbing)? */
export function wallAhead(b: Body, yaw: number, solid: SolidFn): boolean {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const reach = PLAYER.width / 2 + 0.3;
  const x = Math.floor(b.x + fx * reach), z = Math.floor(b.z + fz * reach);
  return solid(x, Math.floor(b.y + 0.5), z) || solid(x, Math.floor(b.y + 1.2), z);
}

/**
 * Ledge mantle: a wall ahead whose top (within 2.6 blocks above the feet) has 2 free blocks above it.
 * Returns the y to stand on, or null.
 */
export function mantleTarget(b: Body, yaw: number, solid: SolidFn): number | null {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const x = Math.floor(b.x + fx * (PLAYER.width / 2 + 0.35)), z = Math.floor(b.z + fz * (PLAYER.width / 2 + 0.35));
  const base = Math.floor(b.y);
  for (let top = base; top <= base + 2; top++) {
    if (solid(x, top, z) && !solid(x, top + 1, z) && !solid(x, top + 2, z)) {
      // Also require head room above the player while climbing.
      if (!solid(Math.floor(b.x), top + 1, Math.floor(b.z)) && !solid(Math.floor(b.x), top + 2, Math.floor(b.z))) return top + 1;
    }
  }
  return null;
}

/**
 * Blink destination: march along the look ray up to `maxDist`, stop before solids, then find a nearby
 * spot (±2 blocks vertically) where the player's 2-block body fits. Returns feet position or null.
 */
export function blinkTarget(
  eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, maxDist: number, solid: SolidFn,
): { x: number; y: number; z: number } | null {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const d = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
  let t = 0;
  let last = { ...eye };
  while (t < maxDist) {
    t += 0.25;
    const p = { x: eye.x + d.x * t, y: eye.y + d.y * t, z: eye.z + d.z * t };
    if (solid(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))) break;
    last = p;
  }
  // Back off slightly so we don't end up touching the wall.
  const back = Math.min(0.6, t);
  const px = last.x - d.x * back * 0.5, pz = last.z - d.z * back * 0.5;
  const fx = Math.floor(px), fz = Math.floor(pz);
  const fits = (y: number) => !solid(fx, y, fz) && !solid(fx, y + 1, fz);
  const baseY = Math.floor(last.y - 1.2);
  for (const dy of [0, 1, -1, 2, -2]) {
    const y = baseY + dy;
    if (fits(y)) return { x: fx + 0.5, y, z: fz + 0.5 };
  }
  return null;
}
