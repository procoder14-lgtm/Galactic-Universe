import { Block } from './blocks.js';

export type PlanetId = 'verdania' | 'rubra' | 'glacius' | 'umbra' | 'helios' | 'pyra' | 'thalassa';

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
  /** 'station' = artificial structure in space (no terrain, no LOD, no weather). */
  kind?: 'planet' | 'station';
  /** Orbit radius & colour for the star map. */
  orbit: number;
  mapColor: number;
}

/**
 * Note: multiplayer rooms pick their planet from a fixed list in the server (apps/server/src/index.ts) so that
 * existing rooms keep their planet. New planets are single-player starts and starship destinations.
 */
export const PLANETS: Record<PlanetId, PlanetDef> = {
  verdania: {
    id: 'verdania', name: 'Verdania', description: 'A temperate green world of forests, beaches and oceans.',
    surface: Block.Grass, subsurface: Block.Dirt, rock: Block.Stone, shore: Block.Sand, liquid: Block.Water,
    treeChance: 0.012, heightScale: 18, baseHeight: 36, sky: 0x4a90e8, fog: 0xc4e0f8, sunColor: 0xfff4e0,
    gravityScale: 1, creature: 'grazer', orbit: 3, mapColor: 0x4fa860,
  },
  rubra: {
    id: 'rubra', name: 'Rubra', description: 'A rust-red desert planet with towering mesas and rich iron.',
    surface: Block.RedSand, subsurface: Block.RedSand, rock: Block.RedRock, shore: Block.RedSand, liquid: Block.Air,
    treeChance: 0, heightScale: 26, baseHeight: 34, sky: 0xd8584c, fog: 0xf2a080, sunColor: 0xffd8b8,
    gravityScale: 0.8, creature: 'scuttler', orbit: 4.4, mapColor: 0xc8693a,
  },
  glacius: {
    id: 'glacius', name: 'Glacius', description: 'A frozen world of snowfields and frozen seas.',
    surface: Block.Snow, subsurface: Block.Dirt, rock: Block.Stone, shore: Block.Snow, liquid: Block.Ice,
    treeChance: 0.004, heightScale: 22, baseHeight: 36, sky: 0xc8dcf0, fog: 0xe0ecf8, sunColor: 0xe8f0ff,
    gravityScale: 1, creature: 'grazer', orbit: 5.8, mapColor: 0xcfe4f6,
  },
  umbra: {
    id: 'umbra', name: 'Umbra', description: 'A violet moon of glowcap forests and spore-lit moss.',
    surface: Block.AlienMoss, subsurface: Block.Basalt, rock: Block.Basalt, shore: Block.Basalt, liquid: Block.Air,
    treeChance: 0, heightScale: 14, baseHeight: 34, sky: 0x8a5ad8, fog: 0xc8a0f0, sunColor: 0xf0d8ff,
    gravityScale: 0.6, creature: 'scuttler', orbit: 7.2, mapColor: 0x7a4fc0,
  },
  pyra: {
    id: 'pyra', name: 'Pyra', description: 'A volcanic world of black basalt ridges and glowing lava seas.',
    surface: Block.Basalt, subsurface: Block.Basalt, rock: Block.Basalt, shore: Block.Basalt, liquid: Block.Lava,
    treeChance: 0, heightScale: 24, baseHeight: 35, sky: 0x6a2a1e, fog: 0xa04a2a, sunColor: 0xffc890,
    gravityScale: 1.1, creature: 'scuttler', orbit: 2.2, mapColor: 0xe0502a,
  },
  thalassa: {
    id: 'thalassa', name: 'Thalassa', description: 'An ocean planet of turquoise seas and scattered sandy islands.',
    surface: Block.Grass, subsurface: Block.Sand, rock: Block.Stone, shore: Block.Sand, liquid: Block.Water,
    treeChance: 0.01, heightScale: 12, baseHeight: 27, sky: 0x2aa8e0, fog: 0xa8e8f0, sunColor: 0xfff8e8,
    gravityScale: 1, creature: 'grazer', orbit: 8.6, mapColor: 0x2ab8c8,
  },
  helios: {
    id: 'helios', name: 'Helios Station', description: 'An orbital trading station between the worlds.',
    surface: Block.MetalPlate, subsurface: Block.MetalPlate, rock: Block.MetalPlate, shore: Block.MetalPlate, liquid: Block.Air,
    treeChance: 0, heightScale: 0, baseHeight: 48, sky: 0x02030a, fog: 0x02030a, sunColor: 0xfff8f0,
    gravityScale: 0.9, creature: 'none', kind: 'station', orbit: 3.7, mapColor: 0xffd060,
  },
};

/** Planets a new world can start on (stations are reached by starship). */
export const PLANET_LIST = Object.values(PLANETS).filter((p) => p.kind !== 'station');
export const DESTINATIONS = Object.values(PLANETS);
