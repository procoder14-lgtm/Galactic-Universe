import { RECIPES, type Recipe } from '@galactic/shared';
import type { Inventory } from './inventory.js';

/** What crafting stations are within reach. A bare boolean means "near a Fabricator" (which also works as a table). */
export type Near = boolean | { station: boolean; bench: boolean };

export function canCraft(inv: Inventory, recipe: Recipe, near: Near): boolean {
  const station = typeof near === 'boolean' ? near : near.station;
  const bench = typeof near === 'boolean' ? near : near.bench || near.station;
  if (recipe.station && !station) return false;
  if (recipe.bench && !bench) return false;
  return Object.entries(recipe.inputs).every(([item, n]) => inv.count(item) >= n);
}

/** Consumes inputs and adds the output. Returns false (and changes nothing) if not possible. */
export function craft(inv: Inventory, recipe: Recipe, near: Near): boolean {
  if (!canCraft(inv, recipe, near)) return false;
  for (const [item, n] of Object.entries(recipe.inputs)) inv.remove(item, n);
  const left = inv.add(recipe.output.item, recipe.output.count);
  if (left > 0) {
    // Inventory full: refund so nothing is lost.
    inv.remove(recipe.output.item, recipe.output.count - left);
    for (const [item, n] of Object.entries(recipe.inputs)) inv.add(item, n);
    return false;
  }
  return true;
}

export function findRecipe(id: string): Recipe | undefined {
  return RECIPES.find((r) => r.id === id);
}
