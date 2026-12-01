import { Block } from './blocks.js';

export type ItemKind = 'block' | 'material' | 'tool' | 'food' | 'seed' | 'weapon' | 'vehicle' | 'companion';

/** How a weapon is held and animated (also picks its first-person model). */
export type WeaponStyle = 'saber' | 'katana' | 'sword' | 'blade' | 'bow' | 'kunai' | 'sniper' | 'pistol' | 'rifle' | 'scatter' | 'blaster';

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
  style?: WeaponStyle;
  /** Blade / bolt colour for glowing weapons. */
  glow?: number;
  /** Ranged: number of pellets per shot (spread). */
  pellets?: number;
  /** Ranged: zoom factor when aiming down the scope. */
  scope?: number;
  /** Ranged: visible projectile (arrow / kunai) rather than an instant bolt. */
  projectile?: boolean;
  /** Companion items: the droid deployed. */
  droid?: 'rollo' | 'tinker' | 'sentry' | 'medic' | 'porter';
  /** Held light: radius in blocks (torches, sabers, glowing crystals light up the area around you). */
  light?: number;
  /** Held light colour (defaults to `glow`, then the item colour). */
  lightColor?: number;
  /** Flavour text shown in the inventory. */
  info?: string;
}

const blockItem = (id: string, name: string, places: Block, color: number): ItemDef => ({
  id, name, kind: 'block', places, stack: 64, color,
});
const mat = (id: string, name: string, color: number, info?: string): ItemDef => ({ id, name, kind: 'material', stack: 64, color, info });
const melee = (id: string, name: string, style: WeaponStyle, color: number, damage: number, cooldown: number, extra: Partial<ItemDef> = {}): ItemDef =>
  ({ id, name, kind: 'weapon', stack: 1, color, damage, range: 3.5, cooldown, style, ...extra });
const gun = (id: string, name: string, style: WeaponStyle, color: number, damage: number, range: number, cooldown: number, ammo: string, extra: Partial<ItemDef> = {}): ItemDef =>
  ({ id, name, kind: 'weapon', stack: 1, color, damage, range, cooldown, ammo, style, ...extra });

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
  lamp: { ...blockItem('lamp', 'Star Lamp', Block.Lamp, 0xfff1b0), light: 11 },
  torch: { ...blockItem('torch', 'Torch', Block.Torch, 0xffb050), light: 10, lightColor: 0xffb060, info: 'Lights up the area while you hold it. Place it on the ground to light up caves.' },
  workbench: blockItem('workbench', 'Crafting Table', Block.Workbench, 0xb08050),
  crafting_table: blockItem('crafting_table', 'Fabricator', Block.CraftingTable, 0x5c7a8a),
  basalt: blockItem('basalt', 'Basalt', Block.Basalt, 0x3c3a40),
  coal: mat('coal', 'Coal', 0x2a2a2a),
  iron_ore: mat('iron_ore', 'Iron Ore', 0xb08d72),
  iron_ingot: mat('iron_ingot', 'Iron Ingot', 0xd8d8d8),
  star_crystal: { ...mat('star_crystal', 'Star Crystal', 0x58e0ff, 'Glowing cyan crystal. Powers lamps, cells and azure sabers.'), light: 4 },
  stick: mat('stick', 'Stick', 0x8a6a42),
  plant_fiber: mat('plant_fiber', 'Plant Fiber', 0x9ac860, 'Twisted from tall grass. Bowstrings and fletching.'),
  arrow: mat('arrow', 'Arrow', 0xc8b090),
  wheat: mat('wheat', 'Wheat', 0xd8c050, 'Bake it, or feed it to a grazer to tame one.'),
  seeds: { id: 'seeds', name: 'Seeds', kind: 'seed', stack: 64, color: 0x7aa040, places: Block.WheatSprout },
  apple: { id: 'apple', name: 'Apple', kind: 'food', stack: 16, color: 0xe03a30, food: 4 },
  raw_meat: { id: 'raw_meat', name: 'Raw Meat', kind: 'food', stack: 16, color: 0xe07070, food: 2, info: 'Cook it at a Fabricator — or win over a vulpin.' },
  cooked_meat: { id: 'cooked_meat', name: 'Grilled Steak', kind: 'food', stack: 16, color: 0x9a5a30, food: 8 },
  raw_fish: { id: 'raw_fish', name: 'Raw Fish', kind: 'food', stack: 16, color: 0x8ab8d8, food: 2, info: 'Caught from lakes and seas. Cook it at a Fabricator.' },
  cooked_fish: { id: 'cooked_fish', name: 'Grilled Fish', kind: 'food', stack: 16, color: 0xd89a50, food: 6 },
  bread: { id: 'bread', name: 'Bread', kind: 'food', stack: 16, color: 0xc89048, food: 6 },
  ration: { id: 'ration', name: 'Space Ration', kind: 'food', stack: 16, color: 0x80a0c0, food: 10 },
  stone_pick: { id: 'stone_pick', name: 'Stone Pickaxe', kind: 'tool', stack: 1, color: 0x8a8d91, mineSpeed: 2.5, tier: 1 },
  iron_pick: { id: 'iron_pick', name: 'Iron Pickaxe', kind: 'tool', stack: 1, color: 0xd8d8d8, mineSpeed: 4.5, tier: 2 },
  crystal_drill: { id: 'crystal_drill', name: 'Crystal Drill', kind: 'tool', stack: 1, color: 0x58e0ff, mineSpeed: 8, tier: 3 },
  plasteel: mat('plasteel', 'Plasteel', 0x8a93a8),
  neuro_core: { ...mat('neuro_core', 'Neuro Core', 0xff5ab0, 'A thinking crystal. The brain of every droid — and violet sabers.'), light: 3 },
  rift_shard: { ...mat('rift_shard', 'Rift Shard', 0xff6a3a, 'Unstable ember crystal. Crimson sabers burn with it.'), light: 3 },
  dark_alloy: blockItem('dark_alloy', 'Dark Alloy', Block.DarkAlloy, 0x2a2d38),
  lab_tile: blockItem('lab_tile', 'Lab Tile', Block.LabTile, 0xe8eef6),
  tech_panel: blockItem('tech_panel', 'Tech Panel', Block.TechPanel, 0x3a4050),
  light_strip: { ...blockItem('light_strip', 'Light Strip', Block.LightStrip, 0x9ae8ff), light: 6 },
  banner: blockItem('banner', 'Faction Banner', Block.Banner, 0xb02030),
  framed_window: blockItem('framed_window', 'Framed Window', Block.FramedWindow, 0x9ab8c8),
  energy_cell: mat('energy_cell', 'Energy Cell', 0x7cf0a0),
  // ── Melee ──
  wood_sword: melee('wood_sword', 'Wooden Sword', 'sword', 0xc49a5c, 4, 0.45),
  stone_sword: melee('stone_sword', 'Stone Sword', 'sword', 0x8a8d91, 5, 0.45),
  iron_sword: melee('iron_sword', 'Iron Sword', 'sword', 0xe0e4ea, 6, 0.42),
  katana: melee('katana', 'Katana', 'katana', 0xdfe8f0, 8, 0.3, { range: 3.8, info: 'Fast, sharp, curved. Quick slashes.' }),
  energy_blade: melee('energy_blade', 'Energy Blade', 'blade', 0x9a7cff, 7, 0.4, { glow: 0xb89cff, light: 6 }),
  photon_saber: melee('photon_saber', 'Photon Saber (Azure)', 'saber', 0x58c8ff, 10, 0.32, { glow: 0x58c8ff, light: 7, range: 4, info: 'A humming blade of light focused through a star crystal.' }),
  photon_saber_crimson: melee('photon_saber_crimson', 'Photon Saber (Crimson)', 'saber', 0xff3a3a, 11, 0.34, { glow: 0xff3a3a, light: 7, range: 4 }),
  photon_saber_violet: melee('photon_saber_violet', 'Photon Saber (Violet)', 'saber', 0xc05aff, 10, 0.28, { glow: 0xc05aff, light: 7, range: 4 }),
  // ── Ranged ──
  bow: gun('bow', 'Bow', 'bow', 0x9a6a3a, 7, 40, 0.7, 'arrow', { projectile: true, info: 'Uses arrows. Silent and long-ranged.' }),
  kunai: gun('kunai', 'Kunai', 'kunai', 0x8a93a8, 6, 22, 0.25, 'kunai', { projectile: true, info: 'Throwing knives — each throw uses one.' }),
  pulse_pistol: gun('pulse_pistol', 'Pulse Pistol', 'pistol', 0x6ad0ff, 4, 20, 0.2, 'energy_cell', { glow: 0x6ad0ff }),
  blaster: gun('blaster', 'Plasma Blaster', 'blaster', 0xff7a4a, 6, 24, 0.35, 'energy_cell', { glow: 0xff9a5a }),
  arc_rifle: gun('arc_rifle', 'Arc Rifle', 'rifle', 0x58e0ff, 3, 30, 0.12, 'energy_cell', { glow: 0x58e0ff }),
  scatter_gun: gun('scatter_gun', 'Scatter Cannon', 'scatter', 0xffc04a, 3, 14, 0.85, 'energy_cell', { pellets: 6, glow: 0xffc04a, info: 'Six bolts per shot. Devastating up close.' }),
  rail_sniper: gun('rail_sniper', 'Rail Sniper', 'sniper', 0x9aff6a, 22, 90, 1.4, 'energy_cell', { scope: 4, glow: 0x9aff6a, info: 'Use/place (right-click) to aim down the scope.' }),
  starship: { id: 'starship', name: 'Starship', kind: 'vehicle', stack: 1, color: 0xdfe6f0 },
  hoe: { id: 'hoe', name: 'Hoe', kind: 'tool', stack: 1, color: 0xb88e52, mineSpeed: 1 },
  // ── Companions ──
  droid_rollo: { id: 'droid_rollo', name: 'Rollo Scout Droid', kind: 'companion', stack: 1, color: 0x3ab0a0, droid: 'rollo', info: 'A zippy rolling scout: ranges ahead, warns you about hostiles, rams enemies.' },
  droid_tinker: { id: 'droid_tinker', name: 'Tinker Repair Droid', kind: 'companion', stack: 1, color: 0xe8b040, droid: 'tinker', info: 'A chunky repair droid on treads. Mends your health and repairs your other droids.' },
  droid_sentry: { id: 'droid_sentry', name: 'Sentry Security Droid', kind: 'companion', stack: 1, color: 0x7a8aff, droid: 'sentry', info: 'A hovering guard that zaps enemies from range.' },
  droid_medic: { id: 'droid_medic', name: 'Mender Medical Droid', kind: 'companion', stack: 1, color: 0xf0f4f8, droid: 'medic', info: 'Hovers at your shoulder and heals you and your pets.' },
  droid_porter: { id: 'droid_porter', name: 'Porter Worker Droid', kind: 'companion', stack: 1, color: 0xd88a3a, droid: 'porter', info: 'A sturdy farmhand: harvests ripe wheat near you and replants it.' },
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
  /** Total inputs (derived from `pattern` when one is given). */
  inputs: Record<string, number>;
  /** Shaped recipe for the crafting grid: rows of key letters, space = empty cell. */
  pattern?: string[];
  key?: Record<string, string>;
  /** Requires standing near a Fabricator block. */
  station?: boolean;
  /** Needs the 3×3 grid of a Crafting Table (a Fabricator works too). */
  bench?: boolean;
}

type RecipeSpec = Omit<Recipe, 'inputs'> & { inputs?: Record<string, number> };

function shaped(r: RecipeSpec): Recipe {
  const inputs: Record<string, number> = { ...(r.inputs ?? {}) };
  if (r.pattern && r.key) {
    for (const row of r.pattern) for (const ch of row) {
      if (ch === ' ') continue;
      const item = r.key[ch];
      inputs[item] = (inputs[item] ?? 0) + 1;
    }
  }
  // Anything bigger than 2×2 needs a crafting table.
  const big = !!r.pattern && (r.pattern.length > 2 || r.pattern.some((row) => row.length > 2));
  return { ...r, inputs, bench: r.bench ?? (big && !r.station) };
}

const K = { P: 'planks', S: 'stick', C: 'cobble', I: 'iron_ingot', X: 'star_crystal', E: 'energy_cell', F: 'plant_fiber', G: 'glass', M: 'metal_plate', N: 'neuro_core', L: 'plasteel', O: 'coal' };

export const RECIPES: Recipe[] = ([
  { id: 'planks', output: { item: 'planks', count: 4 }, pattern: ['W'], key: { W: 'log' } },
  { id: 'stick', output: { item: 'stick', count: 4 }, pattern: ['P', 'P'], key: K },
  { id: 'torch', output: { item: 'torch', count: 4 }, pattern: ['O', 'S'], key: K },
  { id: 'workbench', output: { item: 'workbench', count: 1 }, pattern: ['PP', 'PP'], key: K },
  { id: 'crafting_table', output: { item: 'crafting_table', count: 1 }, pattern: ['CPC', 'POP', 'CPC'], key: K },
  { id: 'wood_sword', output: { item: 'wood_sword', count: 1 }, pattern: ['P', 'P', 'S'], key: K, bench: true },
  { id: 'stone_sword', output: { item: 'stone_sword', count: 1 }, pattern: ['C', 'C', 'S'], key: K, bench: true },
  { id: 'stone_pick', output: { item: 'stone_pick', count: 1 }, pattern: ['CCC', ' S ', ' S '], key: K },
  { id: 'hoe', output: { item: 'hoe', count: 1 }, pattern: ['PP', ' S', ' S'], key: K },
  { id: 'bow', output: { item: 'bow', count: 1 }, pattern: [' SF', 'S F', ' SF'], key: K },
  { id: 'arrow', output: { item: 'arrow', count: 4 }, pattern: ['C', 'S', 'F'], key: K },
  { id: 'bread', output: { item: 'bread', count: 1 }, pattern: ['WWW'], key: { W: 'wheat' } },
  { id: 'iron_sword', output: { item: 'iron_sword', count: 1 }, pattern: ['I', 'I', 'S'], key: K, bench: true },
  { id: 'iron_pick', output: { item: 'iron_pick', count: 1 }, pattern: ['III', ' S ', ' S '], key: K },
  { id: 'katana', output: { item: 'katana', count: 1 }, pattern: ['  I', ' I ', 'S  '], key: K },
  { id: 'kunai', output: { item: 'kunai', count: 4 }, pattern: [' I', 'S '], key: K, bench: true },
  { id: 'iron_ingot', output: { item: 'iron_ingot', count: 1 }, pattern: ['R', 'O'], key: { R: 'iron_ore', O: 'coal' }, station: true },
  { id: 'glass', output: { item: 'glass', count: 2 }, pattern: ['DD', 'O '], key: { D: 'sand', O: 'coal' }, station: true },
  { id: 'cooked_fish', output: { item: 'cooked_fish', count: 2 }, pattern: ['FF', ' O'], key: { F: 'raw_fish', O: 'coal' }, station: true },
  { id: 'cooked_meat', output: { item: 'cooked_meat', count: 2 }, pattern: ['RR', 'O '], key: { R: 'raw_meat', O: 'coal' }, station: true },
  { id: 'metal_plate', output: { item: 'metal_plate', count: 4 }, pattern: ['I'], key: K, station: true },
  { id: 'lamp', output: { item: 'lamp', count: 2 }, pattern: ['X', 'G'], key: K, station: true },
  { id: 'crystal_drill', output: { item: 'crystal_drill', count: 1 }, pattern: ['XXX', ' I ', ' I '], key: K, station: true },
  { id: 'energy_cell', output: { item: 'energy_cell', count: 4 }, pattern: ['X', 'O'], key: K, station: true },
  { id: 'energy_blade', output: { item: 'energy_blade', count: 1 }, pattern: ['X', 'I', 'I'], key: K, station: true },
  { id: 'photon_saber', output: { item: 'photon_saber', count: 1 }, pattern: ['X', 'I', 'E'], key: K, station: true },
  { id: 'photon_saber_crimson', output: { item: 'photon_saber_crimson', count: 1 }, pattern: ['R', 'I', 'E'], key: { ...K, R: 'rift_shard' }, station: true },
  { id: 'photon_saber_violet', output: { item: 'photon_saber_violet', count: 1 }, pattern: ['N', 'I', 'E'], key: K, station: true },
  { id: 'pulse_pistol', output: { item: 'pulse_pistol', count: 1 }, pattern: ['II', ' E'], key: K, station: true },
  { id: 'blaster', output: { item: 'blaster', count: 1 }, pattern: ['IIX', ' EX', '  I'], key: K, station: true },
  { id: 'scatter_gun', output: { item: 'scatter_gun', count: 1 }, pattern: ['III', 'LE ', 'L  '], key: K, station: true },
  { id: 'rail_sniper', output: { item: 'rail_sniper', count: 1 }, pattern: ['GII', 'LXL', '  L'], key: K, station: true },
  { id: 'arc_rifle', output: { item: 'arc_rifle', count: 1 }, pattern: ['LLN', 'ILN', 'IL '], key: K, station: true },
  { id: 'dark_alloy', output: { item: 'dark_alloy', count: 4 }, pattern: [' C ', 'CLC', ' C '], key: K, station: true },
  { id: 'ration', output: { item: 'ration', count: 2 }, pattern: ['B', 'X'], key: { ...K, B: 'bread' }, station: true },
  { id: 'droid_rollo', output: { item: 'droid_rollo', count: 1 }, pattern: [' G ', 'MNM', ' M '], key: K, station: true },
  { id: 'droid_tinker', output: { item: 'droid_tinker', count: 1 }, pattern: ['MGM', 'MNM', 'I I'], key: K, station: true },
  { id: 'droid_sentry', output: { item: 'droid_sentry', count: 1 }, pattern: ['LNL', 'MEM', ' M '], key: K, station: true },
  { id: 'droid_medic', output: { item: 'droid_medic', count: 1 }, pattern: [' N ', 'GXG', ' M '], key: K, station: true },
  { id: 'droid_porter', output: { item: 'droid_porter', count: 1 }, pattern: ['M M', 'INI', 'M M'], key: K, station: true },
  { id: 'tech_panel', output: { item: 'tech_panel', count: 4 }, pattern: ['MIM', 'I I', 'MIM'], key: K, station: true },
  { id: 'light_strip', output: { item: 'light_strip', count: 4 }, pattern: ['GXG'], key: K, station: true },
  { id: 'banner', output: { item: 'banner', count: 2 }, pattern: ['FFF', 'FRF', ' S '], key: { ...K, R: 'red_sand' }, bench: true },
  { id: 'framed_window', output: { item: 'framed_window', count: 4 }, pattern: [' M ', 'MGM', ' M '], key: K, station: true },
  { id: 'starship', output: { item: 'starship', count: 1 }, inputs: { metal_plate: 16, energy_cell: 8, glass: 4, star_crystal: 4 }, station: true },
] as RecipeSpec[]).map(shaped);

/** Crop a grid of item ids (null = empty) to the bounding box of its filled cells. */
function trimGrid(grid: (string | null)[][]): (string | null)[][] {
  let top = Infinity, bottom = -1, left = Infinity, right = -1;
  grid.forEach((row, y) => row.forEach((c, x) => {
    if (!c) return;
    top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
  }));
  if (bottom < 0) return [];
  const out: (string | null)[][] = [];
  for (let y = top; y <= bottom; y++) out.push(Array.from({ length: right - left + 1 }, (_, i) => grid[y]?.[left + i] ?? null));
  return out;
}

/** Match a crafting grid (rows of item ids or null) against shaped recipes; mirrored shapes count too. */
export function matchGrid(grid: (string | null)[][]): Recipe | null {
  const g = trimGrid(grid);
  if (!g.length) return null;
  const size = Math.max(grid.length, ...grid.map((r) => r.length));
  for (const r of RECIPES) {
    if (!r.pattern || !r.key) continue;
    if (r.bench && size < 3) continue;
    const pat = r.pattern.map((row) => [...row].map((ch) => (ch === ' ' ? null : r.key![ch])));
    const pw = Math.max(...pat.map((row) => row.length));
    const norm = pat.map((row) => Array.from({ length: pw }, (_, i) => row[i] ?? null));
    const same = (p: (string | null)[][]) => p.length === g.length && p.every((row, y) => row.length === g[y].length && row.every((c, x) => c === g[y][x]));
    if (same(norm) || same(norm.map((row) => [...row].reverse()))) return r;
  }
  return null;
}
