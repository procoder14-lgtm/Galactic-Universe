import { Block } from './blocks.js';

/**
 * Texture layers for the block texture array (16×16 pixel art, drawn procedurally by the client —
 * original art, nothing copied). Order = layer index; the mesher writes the index per vertex.
 */
export const TEXTURES = [
  'missing', 'grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'water', 'log_side', 'log_top', 'leaves',
  'planks', 'cobble', 'coal_ore', 'iron_ore', 'crystal_ore', 'bedrock', 'red_sand', 'red_rock', 'snow', 'snow_side',
  'ice', 'glass', 'metal_plate', 'lamp', 'farmland', 'wheat', 'wheat_sprout', 'fabricator_top', 'fabricator_side',
  'alien_moss_top', 'alien_moss_side', 'basalt', 'dark_alloy', 'conduit', 'lab_tile', 'reactor', 'beacon', 'alien_stem',
  'alien_cap', 'red_crystal', 'fungus', 'power_core', 'crate', 'tall_grass', 'red_flower', 'blue_flower',
  'workbench_top', 'workbench_side', 'water_flow', 'torch', 'chest_top', 'chest_side', 'lava',
  'tech_panel', 'tech_panel_top', 'light_strip', 'banner', 'framed_window',
] as const;
export type TextureName = (typeof TEXTURES)[number];
export const TEX: Record<TextureName, number> = Object.fromEntries(TEXTURES.map((n, i) => [n, i])) as Record<TextureName, number>;

/** [top, side, bottom] texture per block. */
const FACES: Partial<Record<Block, [TextureName, TextureName, TextureName]>> = {
  [Block.Grass]: ['grass_top', 'grass_side', 'dirt'],
  [Block.Dirt]: ['dirt', 'dirt', 'dirt'],
  [Block.Stone]: ['stone', 'stone', 'stone'],
  [Block.Sand]: ['sand', 'sand', 'sand'],
  [Block.Water]: ['water', 'water', 'water'],
  [Block.Log]: ['log_top', 'log_side', 'log_top'],
  [Block.Leaves]: ['leaves', 'leaves', 'leaves'],
  [Block.Planks]: ['planks', 'planks', 'planks'],
  [Block.Cobble]: ['cobble', 'cobble', 'cobble'],
  [Block.CoalOre]: ['coal_ore', 'coal_ore', 'coal_ore'],
  [Block.IronOre]: ['iron_ore', 'iron_ore', 'iron_ore'],
  [Block.CrystalOre]: ['crystal_ore', 'crystal_ore', 'crystal_ore'],
  [Block.Bedrock]: ['bedrock', 'bedrock', 'bedrock'],
  [Block.RedSand]: ['red_sand', 'red_sand', 'red_sand'],
  [Block.RedRock]: ['red_rock', 'red_rock', 'red_rock'],
  [Block.Snow]: ['snow', 'snow_side', 'dirt'],
  [Block.Ice]: ['ice', 'ice', 'ice'],
  [Block.Glass]: ['glass', 'glass', 'glass'],
  [Block.MetalPlate]: ['metal_plate', 'metal_plate', 'metal_plate'],
  [Block.Lamp]: ['lamp', 'lamp', 'lamp'],
  [Block.Farmland]: ['farmland', 'dirt', 'dirt'],
  [Block.Wheat]: ['wheat', 'wheat', 'wheat'],
  [Block.WheatSprout]: ['wheat_sprout', 'wheat_sprout', 'wheat_sprout'],
  [Block.CraftingTable]: ['fabricator_top', 'fabricator_side', 'planks'],
  [Block.AlienMoss]: ['alien_moss_top', 'alien_moss_side', 'basalt'],
  [Block.Basalt]: ['basalt', 'basalt', 'basalt'],
  [Block.DarkAlloy]: ['dark_alloy', 'dark_alloy', 'dark_alloy'],
  [Block.Conduit]: ['conduit', 'conduit', 'conduit'],
  [Block.LabTile]: ['lab_tile', 'lab_tile', 'lab_tile'],
  [Block.Reactor]: ['reactor', 'reactor', 'reactor'],
  [Block.Beacon]: ['beacon', 'beacon', 'beacon'],
  [Block.AlienStem]: ['alien_stem', 'alien_stem', 'alien_stem'],
  [Block.AlienCap]: ['alien_cap', 'alien_cap', 'alien_cap'],
  [Block.RedCrystal]: ['red_crystal', 'red_crystal', 'red_crystal'],
  [Block.Fungus]: ['fungus', 'fungus', 'fungus'],
  [Block.PowerCore]: ['power_core', 'power_core', 'power_core'],
  [Block.SupplyCrate]: ['crate', 'crate', 'crate'],
  [Block.TallGrass]: ['tall_grass', 'tall_grass', 'tall_grass'],
  [Block.RedFlower]: ['red_flower', 'red_flower', 'red_flower'],
  [Block.BlueFlower]: ['blue_flower', 'blue_flower', 'blue_flower'],
  [Block.Workbench]: ['workbench_top', 'workbench_side', 'planks'],
  [Block.Torch]: ['torch', 'torch', 'torch'],
  [Block.Chest]: ['chest_top', 'chest_side', 'chest_top'],
  [Block.Lava]: ['lava', 'lava', 'lava'],
  [Block.TechPanel]: ['tech_panel_top', 'tech_panel', 'tech_panel_top'],
  [Block.LightStrip]: ['light_strip', 'light_strip', 'light_strip'],
  [Block.Banner]: ['dark_alloy', 'banner', 'dark_alloy'],
  [Block.FramedWindow]: ['framed_window', 'framed_window', 'framed_window'],
};

/** Precomputed lookup: LAYER[block * 3 + (0 top | 1 side | 2 bottom)]. */
export const FACE_LAYER = new Uint8Array(256 * 3);
for (const [id, f] of Object.entries(FACES)) {
  const b = Number(id) * 3;
  FACE_LAYER[b] = TEX[f![0]]; FACE_LAYER[b + 1] = TEX[f![1]]; FACE_LAYER[b + 2] = TEX[f![2]];
}
