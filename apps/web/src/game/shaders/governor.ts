import { DOWNGRADE_ORDER, type ShaderEffect, type ShaderFeatures } from './config';

/**
 * Keeps the game smooth: if the frame rate stays well under target *after* dynamic resolution has
 * already dropped as far as it can, switch off the most expensive effect that is still running.
 * It only ever turns things off (never back on by itself) so it cannot oscillate; changing the
 * shader settings resets it.
 */
export class ShaderGovernor {
  readonly disabled = new Set<ShaderEffect>();
  private slow = 0;
  private cooldown = 0;

  reset() { this.disabled.clear(); this.slow = 0; this.cooldown = 4; }

  /**
   * Call about once a second with the measured FPS. Returns the effect switched off this time, if any.
   */
  check(fps: number, target: number, resAtMinimum: boolean, f: ShaderFeatures, dt: number): ShaderEffect | null {
    this.cooldown -= dt;
    if (this.cooldown > 0 || fps <= 0) return null;
    if (fps < target * 0.82 && resAtMinimum) this.slow++;
    else this.slow = Math.max(0, this.slow - 1);
    if (this.slow < 3) return null;
    this.slow = 0;
    this.cooldown = 5; // give the change time to show up in the numbers
    const next = DOWNGRADE_ORDER.find((e) => f.on[e]);
    if (!next) return null;
    this.disabled.add(next);
    return next;
  }
}
