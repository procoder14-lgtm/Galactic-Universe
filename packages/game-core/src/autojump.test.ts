import { describe, expect, it } from 'vitest';
import { PLAYER } from '@galactic/shared';
import { autoJumpWanted } from './parkour.js';
import { moveBody, type Body } from './physics.js';

/** Flat floor at y = -1 plus whatever blocks a test adds. */
function world(extra: [number, number, number][]) {
  const set = new Set(extra.map((p) => p.join(',')));
  return (x: number, y: number, z: number) => y < 0 || set.has(`${x},${y},${z}`);
}
const body = (x = 0.5, z = 0.5): Body => ({ x, y: 0, z, vx: 0, vy: 0, vz: 0, onGround: true });
const N = [0, -1] as const; // walking north (−Z)

describe('auto-jump', () => {
  it('hops onto a one-block step ahead', () => {
    const s = world([[0, 0, -1]]);
    expect(autoJumpWanted(body(0.5, 0.35), N[0], N[1], 4.3, s)).toBe(true);
    expect(autoJumpWanted(body(0.5, 0.9), N[0], N[1], 4.3, s)).toBe(false); // still too far away
  });

  it('never tries a two-block wall, a step with no room on top, or under a low ceiling', () => {
    expect(autoJumpWanted(body(0.5, 0.35), ...N, 4.3, world([[0, 0, -1], [0, 1, -1]]))).toBe(false);
    expect(autoJumpWanted(body(0.5, 0.35), ...N, 4.3, world([[0, 0, -1], [0, 2, -1]]))).toBe(false);
    expect(autoJumpWanted(body(0.5, 0.35), ...N, 4.3, world([[0, 0, -1], [0, 2, 0]]))).toBe(false);
  });

  it('does not climb a low wall you are only brushing past at a shallow angle', () => {
    const s = world([[1, 0, 0], [1, 0, -1], [1, 0, -2]]); // low wall along the east side
    const b = body(0.69, 0.5);
    const a = 0.35; // walking mostly north, slightly into the wall
    expect(autoJumpWanted(b, Math.sin(a), -Math.cos(a), 4.3, s)).toBe(false);
    // Walking straight at it does.
    expect(autoJumpWanted(b, 1, 0, 4.3, s)).toBe(true);
  });

  it('only on the ground, and not when walking away from the step', () => {
    const s = world([[0, 0, -1]]);
    expect(autoJumpWanted({ ...body(0.5, 0.35), onGround: false }, ...N, 4.3, s)).toBe(false);
    expect(autoJumpWanted(body(0.5, 0.35), 0, 1, 4.3, s)).toBe(false);
  });

  it('a normal jump started by auto-jump clears the step smoothly (no teleport)', () => {
    const s = world([[0, 0, -1], [0, 0, -2], [0, 0, -3]]);
    const b = body(0.5, 0.6);
    let maxRise = 0, jumped = false;
    for (let i = 0; i < 45; i++) {
      const dt = 1 / 60;
      b.vz = -PLAYER.walkSpeed;
      b.vy -= PLAYER.gravity * dt;
      if (!jumped && autoJumpWanted(b, 0, -1, PLAYER.walkSpeed, s)) { b.vy = PLAYER.jumpVelocity; jumped = true; }
      const y0 = b.y;
      moveBody(b, dt, s);
      maxRise = Math.max(maxRise, b.y - y0);
    }
    expect(jumped).toBe(true);
    expect(b.y).toBe(1);               // standing on the step
    expect(b.z).toBeLessThan(-0.5);    // and kept walking forward
    expect(maxRise).toBeLessThan(0.2); // risen gradually, never a whole block in one frame
  });
});
