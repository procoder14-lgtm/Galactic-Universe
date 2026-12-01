import type { CreatureKind } from '@galactic/game-core';
import type { Archetype } from './models';
import type { Rig } from './rig';

/**
 * Procedural animation for every body type. Everything is driven by a few numbers the view already
 * knows (speed, gait phase, flags from the simulation, time since attack/hurt, where to look), so it
 * works the same for local and server-driven creatures and costs a handful of rotations per frame.
 */
export const F = {
  HURT: 1, WINDUP: 2, CHARGE: 4, STUNNED: 8, OWNED: 16, SIT: 32, ATTACK: 64, SLEEP: 128, EAT: 256, ENGAGED: 512, FLEE: 1024, BLOCK: 2048,
} as const;

export interface AnimState {
  kind: CreatureKind;
  t: number;
  dt: number;
  /** horizontal speed (blocks/s) */
  speed: number;
  /** gait phase (advances with distance) */
  phase: number;
  flags: number;
  /** 1 → 0 over an attack */
  attack: number;
  /** 1 → 0 after being hit */
  hurt: number;
  /** head turn relative to the body (radians) */
  lookYaw: number;
  lookPitch: number;
  /** turning rate (radians/s) — flyers bank into turns */
  turn: number;
  airborne: boolean;
  /** per-individual offset so herds don't move in lockstep */
  seed: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (k: number) => k * k * (3 - 2 * k);

function pose(r: Rig, name: string, rx = 0, ry = 0, rz = 0, px = 0, py = 0, pz = 0) {
  const p = r.parts[name];
  const rest = r.rest[name];
  if (!p || !rest) return;
  p.rotation.set(rest.r.x + rx, rest.r.y + ry, rest.r.z + rz);
  p.position.set(rest.p.x + px, rest.p.y + py, rest.p.z + pz);
}

/** 0→1→0 swing curve for an attack (fast strike, slower recovery). */
const strike = (a: number) => (a <= 0 ? 0 : a > 0.7 ? (1 - a) / 0.3 : a / 0.7);

export function animate(r: Rig, arch: Archetype, s: AnimState) {
  const f = s.flags;
  const has = (b: number) => (f & b) !== 0;
  const walk = clamp(s.speed / 2.5, 0, 1);
  const run = clamp((s.speed - 2.5) / 3, 0, 1);
  const ph = s.phase;
  const t = s.t + s.seed;
  const hurtRoll = s.hurt > 0 ? Math.sin(s.hurt * 18) * 0.15 * s.hurt : 0;
  const st = strike(s.attack);
  // Hurt flash (red) on the body material.
  r.lam.emissive.setRGB(s.hurt * 0.6, s.hurt * 0.08, s.hurt * 0.05);

  switch (arch) {
    case 'quad': {
      const sleep = has(F.SLEEP) || has(F.SIT);
      const eat = has(F.EAT);
      const amp = (0.55 + 0.45 * run) * walk;
      if (sleep) {
        const breathe = Math.sin(t * 1.6) * 0.02;
        pose(r, 'body', 0, 0, has(F.SIT) ? 0 : 0.08, 0, -0.18 + breathe, 0);
        for (const [n, k] of [['legFL', -1.3], ['legFR', -1.3], ['legBL', 1.2], ['legBR', 1.2]] as const) pose(r, n, k, 0, 0, 0, -0.08, 0);
        pose(r, 'head', has(F.SIT) ? -0.1 + s.lookPitch : 0.45, has(F.SIT) ? s.lookYaw : 0.5, 0);
        pose(r, 'tail', 0, Math.sin(t * (has(F.OWNED) ? 6 : 1)) * 0.2, 0);
        break;
      }
      const bob = Math.abs(Math.sin(ph)) * 0.06 * walk;
      pose(r, 'body', -run * 0.08, 0, hurtRoll, 0, bob + Math.sin(t * 1.8) * 0.006, 0);
      pose(r, 'legFL', Math.sin(ph) * amp + (s.airborne ? -0.7 : 0));
      pose(r, 'legBR', Math.sin(ph) * amp + (s.airborne ? 0.6 : 0));
      pose(r, 'legFR', Math.sin(ph + Math.PI) * amp + (s.airborne ? -0.7 : 0));
      pose(r, 'legBL', Math.sin(ph + Math.PI) * amp + (s.airborne ? 0.6 : 0));
      // Head: graze (down + nibble), bite (lunge), or look at whatever caught its attention.
      if (eat) pose(r, 'head', 0.85 + Math.sin(t * 9) * 0.07, Math.sin(t * 0.7) * 0.2, 0, 0, -0.12, -0.04);
      else pose(r, 'head', s.lookPitch - st * 0.5 + (has(F.FLEE) ? -0.2 : 0), s.lookYaw, 0, 0, 0, -st * 0.18);
      const wag = has(F.OWNED) ? 0.6 : has(F.ENGAGED) ? 0.15 : 0.25;
      pose(r, 'tail', -0.2 + walk * 0.3, Math.sin(t * (has(F.OWNED) ? 10 : 3)) * wag, 0);
      break;
    }
    case 'hexapod': {
      const amp = 0.5 * walk + 0.05;
      pose(r, 'body', 0, 0, hurtRoll, 0, Math.abs(Math.sin(ph * 2)) * 0.04 * walk, 0);
      for (let i = 0; i < 3; i++) for (const side of ['L', 'R'] as const) {
        const tripod = (i + (side === 'L' ? 0 : 1)) % 2 === 0 ? 0 : Math.PI;
        const sw = Math.sin(ph * 1.4 + tripod);
        pose(r, `leg${i}${side}`, 0, sw * amp * (side === 'L' ? 1 : -1), Math.max(0, Math.cos(ph * 1.4 + tripod)) * 0.3 * walk * (side === 'L' ? 1 : -1));
      }
      // Claws: lazy open/close, raised and snapping when attacking.
      const snap = st > 0 ? Math.sin(st * Math.PI * 2) * 0.5 : Math.sin(t * 2) * 0.08;
      pose(r, 'clawL', -st * 0.7 - (has(F.ENGAGED) ? 0.25 : 0), snap, 0);
      pose(r, 'clawR', -st * 0.7 - (has(F.ENGAGED) ? 0.25 : 0), -snap, 0);
      pose(r, 'eyes', s.lookPitch * 0.5, s.lookYaw * 0.6, Math.sin(t * 3) * 0.08);
      break;
    }
    case 'biped':
    case 'golem': {
      const heavy = arch === 'golem';
      const amp = (heavy ? 0.4 : 0.65 + 0.3 * run) * walk;
      const lean = run * 0.18 + (has(F.CHARGE) ? 0.45 : 0) + (has(F.WINDUP) && s.kind === 'brute' ? 0.25 : 0);
      const bob = Math.abs(Math.sin(ph)) * (heavy ? 0.08 : 0.05) * walk;
      const sway = heavy ? Math.sin(ph) * 0.05 * walk : 0;
      const stunned = has(F.STUNNED);
      pose(r, 'body', -lean + (stunned ? Math.sin(t * 6) * 0.1 : 0), 0, hurtRoll + sway, 0, bob + Math.sin(t * 1.5) * 0.006, 0);
      const stomp = s.kind === 'juggernaut' && st > 0 && !has(F.WINDUP) ? st : 0;
      pose(r, 'legL', Math.sin(ph) * amp - stomp * 0.9);
      pose(r, 'legR', Math.sin(ph + Math.PI) * amp);
      pose(r, 'head', s.lookPitch + (stunned ? Math.sin(t * 9) * 0.2 : 0), s.lookYaw, stunned ? Math.sin(t * 7) * 0.2 : 0);
      // Arms: counter-swing by default; each kind has its own attack and combat stance.
      let aL = -Math.sin(ph) * amp * 0.8, aR = Math.sin(ph) * amp * 0.8, aLz = 0, aRz = 0, aLy = 0, aRy = 0;
      switch (s.kind) {
        case 'stalker':
          aL -= has(F.ENGAGED) ? 0.4 : 0; aR -= has(F.ENGAGED) ? 0.4 : 0;
          if (st > 0) { aR = -2.4 * ease(st) + 0.6 * (1 - st); aRz = -0.4 * st; }
          break;
        case 'brute':
          if (has(F.WINDUP)) { aL = 0.9; aR = 0.9; }
          if (has(F.CHARGE)) { aL = -0.6; aR = -0.6; }
          if (st > 0) { aL = aR = -2.6 * ease(st); }
          break;
        case 'warden':
          if (st > 0) { aL = aR = -2.8 * ease(st); aLz = 0.3 * st; aRz = -0.3 * st; }
          else { aLz = 0.08; aRz = -0.08; }
          break;
        case 'trooper':
          // Rifle up when engaged/aiming; recoil kick when firing.
          if (has(F.ENGAGED) || has(F.WINDUP) || st > 0) { aR = -1.45 + st * 0.35; aL = -1.15; aLy = 0.6; aRy = 0.1; }
          break;
        case 'juggernaut':
          if (has(F.ENGAGED) || has(F.WINDUP)) { aL = -1.1; aLy = 0.5; aR = -1.45 + (st > 0 && has(F.WINDUP) === false ? st * 0.3 : 0); }
          if (has(F.BLOCK)) aL -= 0.2;
          break;
        case 'sentinel':
          if (has(F.ENGAGED)) aR = -0.9;
          if (st > 0) aR = -2.2 * ease(st) + 0.4;
          break;
        case 'porter':
          if (st > 0) { aL = aR = -1.4 * Math.sin(st * Math.PI); }
          break;
      }
      pose(r, 'armL', aL, aLy, aLz);
      pose(r, 'armR', aR, aRy, aRz);
      break;
    }
    case 'hover': {
      const bobY = Math.sin(t * 2.2) * 0.05;
      const pitch = clamp(-s.speed * 0.06, -0.35, 0.2) + st * 0.15;
      const roll = clamp(-s.turn * 0.25, -0.4, 0.4) + hurtRoll;
      pose(r, 'body', pitch, s.kind === 'drone' ? 0 : s.lookYaw * 0.6, roll, 0, bobY, 0);
      for (let i = 0; i < 4; i++) {
        const rot = r.parts[`rotor${i}`];
        if (rot) { rot.rotation.y += s.dt * (22 + i); rot.position.y = r.rest[`rotor${i}`].p.y + bobY; }
      }
      // Medic arms: reach out to treat, otherwise idle sway.
      const reach = st > 0 ? Math.sin(st * Math.PI) : 0;
      pose(r, 'armL', -reach * 0.9 + Math.sin(t * 1.5) * 0.1, 0.3 * reach, 0, 0, bobY, 0);
      pose(r, 'armR', -reach * 1.1 + Math.sin(t * 1.7 + 1) * 0.1, -0.3 * reach, 0, 0, bobY, 0);
      break;
    }
    case 'roller': {
      const ball = r.parts.ball;
      if (ball) ball.rotation.x -= (s.speed * s.dt) / 0.32;
      const hop = st > 0 ? Math.sin(st * Math.PI) * 0.12 : 0;
      pose(r, 'head', s.lookPitch * 0.5 + clamp(-s.speed * 0.04, -0.25, 0), s.lookYaw, clamp(-s.turn * 0.15, -0.3, 0.3), 0, Math.sin(t * 5) * 0.012 * (1 - walk) + hop, 0);
      break;
    }
    case 'treads': {
      const work = st > 0 ? 1 : 0;
      pose(r, 'body', 0, 0, hurtRoll, 0, Math.sin(ph * 3) * 0.008 * walk, 0);
      pose(r, 'head', s.lookPitch, s.lookYaw, 0);
      pose(r, 'armL', -0.4 * work + Math.sin(t * (work ? 14 : 1.2)) * (work ? 0.15 : 0.08), 0.2 * work);
      pose(r, 'armR', -0.5 * work + Math.sin(t * (work ? 11 : 1.4) + 1) * (work ? 0.25 : 0.08), -0.2 * work, Math.sin(t * 9) * 0.3 * work);
      for (const n of ['treadL', 'treadR']) pose(r, n, 0, 0, 0, 0, Math.sin(ph * 4 + (n === 'treadL' ? 0 : 1)) * 0.006 * walk, 0);
      break;
    }
    case 'fish': {
      // Tail sweeps faster with speed; the body counter-sways; pectoral fins scull; quick roll when hurt.
      const sw = Math.sin(t * (4 + s.speed * 3.5)) * (0.25 + clamp(s.speed / 4, 0, 1) * 0.35);
      pose(r, 'body', clamp(-s.turn * 0.05, -0.3, 0.3), -sw * 0.25, clamp(-s.turn * 0.3, -0.5, 0.5) + hurtRoll * 3, 0, Math.sin(t * 1.7) * 0.02, 0);
      pose(r, 'tail', 0, sw, 0);
      pose(r, 'finL', 0, 0, Math.sin(t * 6) * 0.4);
      pose(r, 'finR', 0, 0, -Math.sin(t * 6) * 0.4);
      if (st > 0) pose(r, 'body', -0.3 * st, -sw * 0.25, 0, 0, 0, -0.15 * st); // lunge bite
      break;
    }
    case 'hopper': {
      // Bounding gait: the body arcs up each stride, back legs kick, ears flop; ears perk when alert.
      const hop = walk > 0.05 ? Math.abs(Math.sin(ph * 2.2)) : 0;
      const alert = has(F.FLEE) || has(F.ENGAGED);
      pose(r, 'body', -hop * 0.35 * walk, 0, hurtRoll, 0, hop * 0.28 * Math.max(walk, run), 0);
      pose(r, 'legBL', hop * 1.1, 0, 0); pose(r, 'legBR', hop * 1.1, 0, 0);
      pose(r, 'legFL', -hop * 0.7, 0, 0); pose(r, 'legFR', -hop * 0.7, 0, 0);
      pose(r, 'head', s.lookPitch * 0.5 + (has(F.EAT) ? 0.5 + Math.sin(t * 9) * 0.05 : 0), s.lookYaw * 0.7, 0);
      const earSwing = alert ? -0.15 : 0.35 + hop * 0.4 + Math.sin(t * 1.3) * 0.05;
      pose(r, 'earL', earSwing, 0, -0.1); pose(r, 'earR', earSwing, 0, 0.1);
      break;
    }
    case 'manta': {
      const flap = Math.sin(t * (has(F.FLEE) ? 9 : 3.2)) * (has(F.FLEE) ? 0.7 : 0.35 + 0.15 * walk);
      pose(r, 'body', clamp(-s.speed * 0.03, -0.2, 0.2), 0, clamp(-s.turn * 0.4, -0.6, 0.6) + hurtRoll, 0, Math.sin(t * 1.3) * 0.08, 0);
      pose(r, 'wingL', 0, 0, flap);
      pose(r, 'wingR', 0, 0, -flap);
      pose(r, 'tail', Math.sin(t * 2.6) * 0.25, Math.sin(t * 1.9) * 0.3, 0);
      break;
    }
  }
}
