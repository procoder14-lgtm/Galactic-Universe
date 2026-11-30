import { Block } from './blocks.js';

export type PlanetId = 'verdania' | 'rubra' | 'glacius' | 'umbra';

export interface PlanetDef {
  id: PlanetId;
  name: string;
  description: string;
  surface: Block;
  subsurface: Block;
  rock: Block;
  shore: Block;
  liquid: Block;
  treeChance: number;
  heightScale: number;
  baseHeight: number;
  sky: number;
  fog: number;
  sunColor: number;
  gravityScale: number;
  creature: 'grazer' | 'scuttler' | 'none';
}

export const PLANETS: Record<PlanetId, PlanetDef> = {
  verdania: {
    id: 'verdania', name: 'Verdania', description: 'A temperate green world of forests, beaches and oceans.',
    surface: Block.Grass, subsurface: Block.Dirt, rock: Block.Stone, shore: Block.Sand, liquid: Block.Water,
    treeChance: 0.012, heightScale: 18, baseHeight: 36, sky: 0x86b8f0, fog: 0xa8cdf2, sunColor: 0xfff4e0,
    gravityScale: 1, creature: 'grazer',
  },
  rubra: {
    id: 'rubra', name: 'Rubra', description: 'A rust-red desert planet with towering mesas and rich iron.',
    surface: Block.RedSand, subsurface: Block.RedSand, rock: Block.RedRock, shore: Block.RedSand, liquid: Block.Air,
    treeChance: 0, heightScale: 26, baseHeight: 34, sky: 0xe0a070, fog: 0xd89a6a, sunColor: 0xffd0a0,
    gravityScale: 0.8, creature: 'scuttler',
  },
  glacius: {
    id: 'glacius', name: 'Glacius', description: 'A frozen world of snowfields and frozen seas.',
    surface: Block.Snow, subsurface: Block.Dirt, rock: Block.Stone, shore: Block.Snow, liquid: Block.Ice,
    treeChance: 0.004, heightScale: 22, baseHeight: 36, sky: 0xc8dcf0, fog: 0xe0ecf8, sunColor: 0xe8f0ff,
    gravityScale: 1, creature: 'grazer',
  },
  umbra: {
    id: 'umbra', name: 'Umbra', description: 'A dark volcanic moon covered in glowing alien moss.',
    surface: Block.AlienMoss, subsurface: Block.Basalt, rock: Block.Basalt, shore: Block.Basalt, liquid: Block.Air,
    treeChance: 0, heightScale: 14, baseHeight: 34, sky: 0x241a3a, fog: 0x2e2246, sunColor: 0xc0a0ff,
    gravityScale: 0.6, creature: 'scuttler',
  },
};

export const PLANET_LIST = Object.values(PLANETS);
