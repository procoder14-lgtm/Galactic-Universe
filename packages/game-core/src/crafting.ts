import { RECIPES, type Recipe } from '@galactic/shared';
import type { Inventory } from './inventory.js';

export function canCraft(inv: Inventory, recipe: Recipe, nearStation: boolean): boolean {
  if (recipe.station && !nearStation) return false;
  return Object.entries(recipe.inputs).every(([item, n]) => inv.count(item) >= n);
}

/** Consumes inputs and adds the output. Returns false (and changes nothing) if not possible. */
export function craft(inv: Inventory, recipe: Recipe, nearStation: boolean): boolean {
  if (!canCraft(inv, recipe, nearStation)) return false;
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
