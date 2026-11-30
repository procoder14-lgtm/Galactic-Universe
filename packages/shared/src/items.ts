import { Block } from './blocks.js';

export type ItemKind = 'block' | 'material' | 'tool' | 'food' | 'seed' | 'weapon' | 'vehicle';

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  /** Block placed when this item is used on a surface. */
  places?: Block;
  stack: number;
  color: number;
  /** Food restores this much hunger. */
  food?: number;
  /** Tool multiplier on mining speed. */
  mineSpeed?: number;
  tier?: number;
  /** Weapons: damage per hit/shot, range in blocks, and ammo item consumed per shot (ranged only). */
  damage?: number;
  range?: number;
  ammo?: string;
  /** Seconds between uses. */
  cooldown?: number;
}

const blockItem = (id: string, name: string, places: Block, color: number): ItemDef => ({
  id, name, kind: 'block', places, stack: 64, color,
});

export const ITEMS: Record<string, ItemDef> = {
  grass: blockItem('grass', 'Grass Block', Block.Grass, 0x5fa83a),
  dirt: blockItem('dirt', 'Dirt', Block.Dirt, 0x7c5a3a),
  stone: blockItem('stone', 'Stone', Block.Stone, 0x8a8d91),
  cobble: blockItem('cobble', 'Cobblestone', Block.Cobble, 0x6f7276),
  sand: blockItem('sand', 'Sand', Block.Sand, 0xdccb8e),
  log: blockItem('log', 'Log', Block.Log, 0x6b4f2c),
  leaves: blockItem('leaves', 'Leaves', Block.Leaves, 0x3f8f2f),
  planks: blockItem('planks', 'Planks', Block.Planks, 0xc49a5c),
  red_sand: blockItem('red_sand', 'Red Sand', Block.RedSand, 0xc8693a),
  red_rock: blockItem('red_rock', 'Red Rock', Block.RedRock, 0x9c4a2e),
  snow: blockItem('snow', 'Snow', Block.Snow, 0xf2f6fa),
  ice: blockItem('ice', 'Ice', Block.Ice, 0xa8d8f0),
  glass: blockItem('glass', 'Glass', Block.Glass, 0xcfeefa),
  metal_plate: blockItem('metal_plate', 'Metal Plate', Block.MetalPlate, 0xb9c2cc),
  lamp: blockItem('lamp', 'Star Lamp', Block.Lamp, 0xfff1b0),
  crafting_table: blockItem('crafting_table', 'Fabricator', Block.CraftingTable, 0x5c7a8a),
  basalt: blockItem('basalt', 'Basalt', Block.Basalt, 0x3c3a40),
  coal: { id: 'coal', name: 'Coal', kind: 'material', stack: 64, color: 0x2a2a2a },
  iron_ore: { id: 'iron_ore', name: 'Iron Ore', kind: 'material', stack: 64, color: 0xb08d72 },
  iron_ingot: { id: 'iron_ingot', name: 'Iron Ingot', kind: 'material', stack: 64, color: 0xd8d8d8 },
  star_crystal: { id: 'star_crystal', name: 'Star Crystal', kind: 'material', stack: 64, color: 0x58e0ff },
  stick: { id: 'stick', name: 'Stick', kind: 'material', stack: 64, color: 0x8a6a42 },
  wheat: { id: 'wheat', name: 'Wheat', kind: 'material', stack: 64, color: 0xd8c050 },
  seeds: { id: 'seeds', name: 'Seeds', kind: 'seed', stack: 64, color: 0x7aa040, places: Block.WheatSprout },
  bread: { id: 'bread', name: 'Bread', kind: 'food', stack: 16, color: 0xc89048, food: 6 },
  ration: { id: 'ration', name: 'Space Ration', kind: 'food', stack: 16, color: 0x80a0c0, food: 10 },
  stone_pick: { id: 'stone_pick', name: 'Stone Pickaxe', kind: 'tool', stack: 1, color: 0x8a8d91, mineSpeed: 2.5, tier: 1 },
  iron_pick: { id: 'iron_pick', name: 'Iron Pickaxe', kind: 'tool', stack: 1, color: 0xd8d8d8, mineSpeed: 4.5, tier: 2 },
  crystal_drill: { id: 'crystal_drill', name: 'Crystal Drill', kind: 'tool', stack: 1, color: 0x58e0ff, mineSpeed: 8, tier: 3 },
  plasteel: { id: 'plasteel', name: 'Plasteel', kind: 'material', stack: 64, color: 0x8a93a8 },
  neuro_core: { id: 'neuro_core', name: 'Neuro Core', kind: 'material', stack: 64, color: 0xff5ab0 },
  rift_shard: { id: 'rift_shard', name: 'Rift Shard', kind: 'material', stack: 64, color: 0xff6a3a },
  dark_alloy: blockItem('dark_alloy', 'Dark Alloy', Block.DarkAlloy, 0x2a2d38),
  lab_tile: blockItem('lab_tile', 'Lab Tile', Block.LabTile, 0xe8eef6),
  energy_cell: { id: 'energy_cell', name: 'Energy Cell', kind: 'material', stack: 64, color: 0x7cf0a0 },
  energy_blade: { id: 'energy_blade', name: 'Energy Blade', kind: 'weapon', stack: 1, color: 0x9a7cff, damage: 7, range: 3.5, cooldown: 0.4 },
  arc_rifle: { id: 'arc_rifle', name: 'Arc Rifle', kind: 'weapon', stack: 1, color: 0x58e0ff, damage: 3, range: 30, ammo: 'energy_cell', cooldown: 0.12 },
  blaster: { id: 'blaster', name: 'Plasma Blaster', kind: 'weapon', stack: 1, color: 0xff7a4a, damage: 6, range: 24, ammo: 'energy_cell', cooldown: 0.35 },
  starship: { id: 'starship', name: 'Starship', kind: 'vehicle', stack: 1, color: 0xdfe6f0 },
  hoe: { id: 'hoe', name: 'Hoe', kind: 'tool', stack: 1, color: 0xb88e52, mineSpeed: 1 },
};

export function itemDef(id: string): ItemDef | undefined {
  return ITEMS[id];
}

/** Item id for a placed block, used by creative pick-block and block drops. */
export function itemForBlock(block: Block): string | undefined {
  return Object.values(ITEMS).find((i) => i.kind === 'block' && i.places === block)?.id;
}

export interface Recipe {
  id: string;
  output: { item: string; count: number };
  inputs: Record<string, number>;
  /** Requires standing near a Fabricator block. */
  station?: boolean;
}

export const RECIPES: Recipe[] = [
  { id: 'planks', output: { item: 'planks', count: 4 }, inputs: { log: 1 } },
  { id: 'stick', output: { item: 'stick', count: 4 }, inputs: { planks: 2 } },
  { id: 'crafting_table', output: { item: 'crafting_table', count: 1 }, inputs: { planks: 4 } },
  { id: 'stone_pick', output: { item: 'stone_pick', count: 1 }, inputs: { cobble: 3, stick: 2 } },
  { id: 'hoe', output: { item: 'hoe', count: 1 }, inputs: { planks: 2, stick: 2 } },
  { id: 'iron_ingot', output: { item: 'iron_ingot', count: 1 }, inputs: { iron_ore: 1, coal: 1 }, station: true },
  { id: 'iron_pick', output: { item: 'iron_pick', count: 1 }, inputs: { iron_ingot: 3, stick: 2 }, station: true },
  { id: 'glass', output: { item: 'glass', count: 2 }, inputs: { sand: 2, coal: 1 }, station: true },
  { id: 'metal_plate', output: { item: 'metal_plate', count: 4 }, inputs: { iron_ingot: 1 }, station: true },
  { id: 'lamp', output: { item: 'lamp', count: 2 }, inputs: { star_crystal: 1, glass: 1 }, station: true },
  { id: 'crystal_drill', output: { item: 'crystal_drill', count: 1 }, inputs: { star_crystal: 3, iron_ingot: 2 }, station: true },
  { id: 'energy_cell', output: { item: 'energy_cell', count: 4 }, inputs: { star_crystal: 1, coal: 1 }, station: true },
  { id: 'energy_blade', output: { item: 'energy_blade', count: 1 }, inputs: { iron_ingot: 2, star_crystal: 1 }, station: true },
  { id: 'blaster', output: { item: 'blaster', count: 1 }, inputs: { iron_ingot: 3, star_crystal: 2, energy_cell: 1 }, station: true },
  { id: 'starship', output: { item: 'starship', count: 1 }, inputs: { metal_plate: 16, energy_cell: 8, glass: 4, star_crystal: 4 }, station: true },
  { id: 'arc_rifle', output: { item: 'arc_rifle', count: 1 }, inputs: { plasteel: 4, neuro_core: 2, iron_ingot: 2 }, station: true },
  { id: 'dark_alloy', output: { item: 'dark_alloy', count: 4 }, inputs: { plasteel: 1, cobble: 4 }, station: true },
  { id: 'bread', output: { item: 'bread', count: 1 }, inputs: { wheat: 3 } },
  { id: 'ration', output: { item: 'ration', count: 2 }, inputs: { bread: 1, star_crystal: 1 }, station: true },
];
