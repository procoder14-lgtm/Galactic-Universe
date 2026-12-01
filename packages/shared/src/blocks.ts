export enum Block {
  Air = 0,
  Grass = 1,
  Dirt = 2,
  Stone = 3,
  Sand = 4,
  Water = 5,
  Log = 6,
  Leaves = 7,
  Planks = 8,
  Cobble = 9,
  CoalOre = 10,
  IronOre = 11,
  CrystalOre = 12,
  Bedrock = 13,
  RedSand = 14,
  RedRock = 15,
  Snow = 16,
  Ice = 17,
  Glass = 18,
  MetalPlate = 19,
  Lamp = 20,
  Farmland = 21,
  Wheat = 22,
  CraftingTable = 23,
  AlienMoss = 24,
  Basalt = 25,
  WheatSprout = 26,
  DarkAlloy = 27,
  Conduit = 28,
  LabTile = 29,
  AlienStem = 30,
  AlienCap = 31,
  RedCrystal = 32,
  Reactor = 33,
  Beacon = 34,
  Fungus = 35,
  PowerCore = 36,
  SupplyCrate = 37,
  TallGrass = 38,
  RedFlower = 39,
  BlueFlower = 40,
  Workbench = 41,
  Torch = 42,
  Chest = 43,
  Lava = 44,
  TechPanel = 45,
  LightStrip = 46,
  Banner = 47,
  FramedWindow = 48,
}

export interface BlockDef {
  id: Block;
  name: string;
  /** Linear-ish sRGB colours used for vertex-colour shading (no texture downloads). */
  top: number;
  side: number;
  bottom: number;
  solid: boolean;
  /** Rendered in the transparent pass and does not hide neighbouring faces. */
  transparent: boolean;
  /** Seconds to break with bare hands in survival. Infinity = unbreakable. */
  hardness: number;
  /** Item dropped when broken (defaults to the block itself). */
  drop?: string | null;
  emissive?: boolean;
  /** Rendered as a crossed-plane plant rather than a cube. */
  plant?: boolean;
}

const d = (
  id: Block,
  name: string,
  top: number,
  side = top,
  bottom = side,
  extra: Partial<BlockDef> = {},
): BlockDef => ({ id, name, top, side, bottom, solid: true, transparent: false, hardness: 1, ...extra });

export const BLOCKS: Record<number, BlockDef> = {
  [Block.Air]: d(Block.Air, 'Air', 0, 0, 0, { solid: false, transparent: true, hardness: 0, drop: null }),
  [Block.Grass]: d(Block.Grass, 'Grass', 0x5fa83a, 0x7c5a3a, 0x7c5a3a, { hardness: 0.6, drop: 'dirt' }),
  [Block.Dirt]: d(Block.Dirt, 'Dirt', 0x7c5a3a, 0x7c5a3a, 0x7c5a3a, { hardness: 0.5 }),
  [Block.Stone]: d(Block.Stone, 'Stone', 0x8a8d91, 0x80848a, 0x7a7e84, { hardness: 1.5, drop: 'cobble' }),
  [Block.Sand]: d(Block.Sand, 'Sand', 0xdccb8e, 0xd6c486, 0xd0be80, { hardness: 0.5 }),
  [Block.Water]: d(Block.Water, 'Water', 0x2f6fd0, 0x2f6fd0, 0x2f6fd0, {
    solid: false, transparent: true, hardness: Infinity, drop: null,
  }),
  [Block.Log]: d(Block.Log, 'Log', 0xa58652, 0x6b4f2c, 0xa58652, { hardness: 1.2 }),
  [Block.Leaves]: d(Block.Leaves, 'Leaves', 0x3f8f2f, 0x3a8429, 0x357a25, { hardness: 0.2, transparent: true }),
  [Block.Planks]: d(Block.Planks, 'Planks', 0xc49a5c, 0xb88e52, 0xae8448, { hardness: 1 }),
  [Block.Cobble]: d(Block.Cobble, 'Cobblestone', 0x6f7276, 0x686b6f, 0x626569, { hardness: 1.6 }),
  [Block.CoalOre]: d(Block.CoalOre, 'Coal Ore', 0x4a4c50, 0x4a4c50, 0x4a4c50, { hardness: 1.8, drop: 'coal' }),
  [Block.IronOre]: d(Block.IronOre, 'Iron Ore', 0xb08d72, 0xa8856a, 0xa08064, { hardness: 2.2, drop: 'iron_ore' }),
  [Block.CrystalOre]: d(Block.CrystalOre, 'Star Crystal Ore', 0x58e0ff, 0x4ac6e8, 0x40b2d4, {
    hardness: 3, drop: 'star_crystal', emissive: true,
  }),
  [Block.Bedrock]: d(Block.Bedrock, 'Bedrock', 0x2a2a2e, 0x2a2a2e, 0x2a2a2e, { hardness: Infinity, drop: null }),
  [Block.RedSand]: d(Block.RedSand, 'Red Sand', 0xc8693a, 0xbf6234, 0xb45b30, { hardness: 0.5 }),
  [Block.RedRock]: d(Block.RedRock, 'Red Rock', 0x9c4a2e, 0x914429, 0x863e25, { hardness: 1.6 }),
  [Block.Snow]: d(Block.Snow, 'Snow', 0xf2f6fa, 0xdfe6ee, 0xd5dde6, { hardness: 0.3 }),
  [Block.Ice]: d(Block.Ice, 'Ice', 0xa8d8f0, 0xa0d0ea, 0x98c8e2, { hardness: 0.6, transparent: true }),
  [Block.Glass]: d(Block.Glass, 'Glass', 0xcfeefa, 0xcfeefa, 0xcfeefa, { hardness: 0.4, transparent: true }),
  [Block.MetalPlate]: d(Block.MetalPlate, 'Metal Plate', 0xb9c2cc, 0xa9b2bc, 0x99a2ac, { hardness: 2.5 }),
  [Block.Lamp]: d(Block.Lamp, 'Star Lamp', 0xfff1b0, 0xffe680, 0xffe680, { hardness: 0.5, emissive: true }),
  [Block.Farmland]: d(Block.Farmland, 'Farmland', 0x5a3d22, 0x6e4f30, 0x6e4f30, { hardness: 0.5, drop: 'dirt' }),
  [Block.Wheat]: d(Block.Wheat, 'Wheat', 0xd8c050, 0xc8b040, 0xc8b040, {
    solid: false, transparent: true, plant: true, hardness: 0.05, drop: 'wheat',
  }),
  [Block.CraftingTable]: d(Block.CraftingTable, 'Fabricator', 0x5c7a8a, 0x8a6a42, 0x8a6a42, { hardness: 1.2 }),
  [Block.Workbench]: d(Block.Workbench, 'Crafting Table', 0xb08050, 0x8a6a42, 0x8a6a42, { hardness: 1.2 }),
  [Block.Torch]: d(Block.Torch, 'Torch', 0xffb050, 0x8a6a42, 0x8a6a42, { solid: false, transparent: true, plant: true, emissive: true, hardness: 0.02, drop: 'torch' }),
  [Block.Chest]: d(Block.Chest, 'Loot Chest', 0xa87a40, 0x8a6030, 0x8a6030, { hardness: 0.8 }),
  [Block.Lava]: d(Block.Lava, 'Lava', 0xff6a1a, 0xff5a10, 0xe84a10, { solid: false, emissive: true, hardness: Infinity, drop: null }),
  [Block.TechPanel]: d(Block.TechPanel, 'Tech Panel', 0x3a4050, 0x343a48, 0x2a2e38, { hardness: 3 }),
  [Block.LightStrip]: d(Block.LightStrip, 'Light Strip', 0x9ae8ff, 0x7ad0f0, 0x5ab0d0, { hardness: 1, emissive: true }),
  [Block.Banner]: d(Block.Banner, 'Faction Banner', 0xb02030, 0xb02030, 0x801820, { hardness: 0.5 }),
  [Block.FramedWindow]: d(Block.FramedWindow, 'Framed Window', 0x9ab8c8, 0x9ab8c8, 0x9ab8c8, { hardness: 0.6, transparent: true }),
  [Block.AlienMoss]: d(Block.AlienMoss, 'Alien Moss', 0x8a4fd0, 0x5a4a6a, 0x5a4a6a, { hardness: 0.6, drop: 'dirt' }),
  [Block.Basalt]: d(Block.Basalt, 'Basalt', 0x3c3a40, 0x36343a, 0x302e34, { hardness: 1.8 }),
  [Block.WheatSprout]: d(Block.WheatSprout, 'Wheat Sprout', 0x6ab040, 0x6ab040, 0x6ab040, {
    solid: false, transparent: true, plant: true, hardness: 0.05, drop: 'seeds',
  }),
  // Enemy fortresses / labs (operations)
  [Block.DarkAlloy]: d(Block.DarkAlloy, 'Dark Alloy', 0x2a2d38, 0x23262f, 0x1e2028, { hardness: 4, drop: 'plasteel' }),
  [Block.Conduit]: d(Block.Conduit, 'Energy Conduit', 0xff4a5a, 0xe0384a, 0xc0303f, { hardness: 2.5, emissive: true, drop: 'neuro_core' }),
  [Block.LabTile]: d(Block.LabTile, 'Lab Tile', 0xe8eef6, 0xd8e0ea, 0xc8d0da, { hardness: 1.5, drop: 'metal_plate' }),
  [Block.Reactor]: d(Block.Reactor, 'Reactor Core', 0x6ff0ff, 0x4ad8f0, 0x40c0d8, { hardness: Infinity, emissive: true, drop: null }),
  [Block.PowerCore]: d(Block.PowerCore, 'Power Core', 0xff3a8a, 0xe02a70, 0xc02060, { hardness: 6, emissive: true, drop: 'rift_shard' }),
  [Block.SupplyCrate]: d(Block.SupplyCrate, 'Supply Crate', 0x5a6a50, 0x4a5a40, 0x3a4a30, { hardness: 0.8, drop: 'energy_cell' }),
  [Block.TallGrass]: d(Block.TallGrass, 'Tall Grass', 0x6fb840, 0x5fa83a, 0x5fa83a, { solid: false, transparent: true, plant: true, hardness: 0.02, drop: null }),
  [Block.RedFlower]: d(Block.RedFlower, 'Ember Bloom', 0xe8403a, 0x4f9a30, 0x4f9a30, { solid: false, transparent: true, plant: true, hardness: 0.02, drop: null }),
  [Block.BlueFlower]: d(Block.BlueFlower, 'Skybell', 0x58a8ff, 0x4f9a30, 0x4f9a30, { solid: false, transparent: true, plant: true, hardness: 0.02, drop: null }),
  [Block.Beacon]: d(Block.Beacon, 'Survey Beacon', 0x9cff7a, 0x7ae060, 0x60c050, { hardness: Infinity, emissive: true, drop: null }),
  // Alien flora
  [Block.AlienStem]: d(Block.AlienStem, 'Alien Stalk', 0xd8b8c8, 0xc89cb4, 0xb88ca4, { hardness: 1 }),
  [Block.AlienCap]: d(Block.AlienCap, 'Glowcap', 0xc23a7a, 0xa8306a, 0x7a2050, { hardness: 0.6, emissive: true, drop: 'neuro_core' }),
  [Block.RedCrystal]: d(Block.RedCrystal, 'Ember Crystal', 0xff5a3a, 0xe8442c, 0xc83a24, { hardness: 3, emissive: true, drop: 'rift_shard' }),
  [Block.Fungus]: d(Block.Fungus, 'Spore Tuft', 0xffb35a, 0xe89a40, 0xe89a40, { solid: false, transparent: true, plant: true, hardness: 0.05, drop: null }),
};

/** Blocks drawn in the alpha-blended pass. */
export const TRANSLUCENT = new Set<number>([Block.Water, Block.Glass, Block.Ice, Block.FramedWindow]);

export const BLOCK_COUNT = Object.keys(BLOCKS).length;

export function blockDef(id: number): BlockDef {
  return BLOCKS[id] ?? BLOCKS[Block.Air];
}

export function isSolid(id: number): boolean {
  return blockDef(id).solid;
}

/** Whether a face of block `a` touching block `b` should be drawn. */
export function faceVisible(a: number, b: number): boolean {
  if (a === Block.Air) return false;
  if (b === Block.Air) return true;
  const db = blockDef(b);
  if (db.plant) return true;
  // Leaves have see-through gaps, so faces behind them stay visible (the "fancy leaves" look).
  if (b === Block.Leaves) return true;
  if (!db.transparent) return false;
  // Same transparent block (water next to water, glass next to glass) hides the shared face.
  return a !== b;
}
