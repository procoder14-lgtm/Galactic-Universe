import { PLANETS, type PlanetId } from '@galactic/shared';
import type { WorldSave } from './save.js';

/** Fuel (energy cells) for one interplanetary jump in survival. */
export const JUMP_FUEL = 2;

/** Each planet in a world has its own terrain; the starting planet keeps the original seed. */
export function planetSeed(save: Pick<WorldSave, 'seed' | 'planet' | 'homePlanet'>, planet: PlanetId = save.planet): number {
  const home = save.homePlanet ?? save.planet;
  if (planet === home) return save.seed;
  let h = 2166136261;
  for (const ch of planet) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (save.seed ^ h) | 0;
}

/**
 * Produce the save for arriving at `dest`: the current planet's edits, crops, outpost and landing
 * spot are stored in `otherPlanets`, and the destination's (if visited before) are restored.
 * The player arrives aboard their ship high above the landing site.
 */
export function travelSave(current: WorldSave, dest: PlanetId, landingHere: [number, number, number]): WorldSave {
  if (!PLANETS[dest]) throw new Error(`Unknown destination ${dest}`);
  if (dest === current.planet) return current;
  const s = structuredClone(current);
  s.homePlanet = current.homePlanet ?? current.planet;
  s.otherPlanets[current.planet] = { edits: s.edits, crops: s.crops, landing: landingHere, outpostPos: s.outpostPos ?? null };
  const there = s.otherPlanets[dest];
  delete s.otherPlanets[dest];
  s.planet = dest;
  s.edits = there?.edits ?? {};
  s.crops = there?.crops ?? {};
  s.outpostPos = there?.outpostPos ?? null;
  s.outpostBuilt = true; // only the home planet gets the stamped outpost
  const land = there?.landing;
  s.player.pos = land ? [land[0], land[1] + 40, land[2]] : [NaN, NaN, NaN];
  s.ship = { pos: s.player.pos, yaw: s.player.yaw, boarded: true };
  s.updatedAt = Date.now();
  return s;
}
