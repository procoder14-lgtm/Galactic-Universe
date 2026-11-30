import { describe, expect, it } from 'vitest';
import { newWorldSave } from './save.js';
import { planetSeed, travelSave } from './travel.js';
import { TerrainGenerator, STATION_DECK } from './terrain.js';
import { Block } from '@galactic/shared';

describe('space travel', () => {
  it('round trip keeps each planet’s edits separate and intact', () => {
    const s = newWorldSave({ id: 'w', name: 'n', seed: 99, planet: 'verdania', mode: 'survival' });
    s.edits = { '0,0': [5, 8] };
    s.crops = { '1,2,3': 10 };
    const onRubra = travelSave(s, 'rubra', [10, 40, 10]);
    expect(onRubra.planet).toBe('rubra');
    expect(onRubra.edits).toEqual({});
    expect(onRubra.homePlanet).toBe('verdania');
    expect(onRubra.ship?.boarded).toBe(true);
    onRubra.edits = { '3,3': [1, 2] };
    const back = travelSave(onRubra, 'verdania', [0, 50, 0]);
    expect(back.edits).toEqual({ '0,0': [5, 8] });
    expect(back.crops).toEqual({ '1,2,3': 10 });
    expect(back.otherPlanets.rubra?.edits).toEqual({ '3,3': [1, 2] });
    expect(back.player.pos).toEqual([10, 80, 10]);
    expect(s.planet).toBe('verdania'); // input not mutated
  });

  it('home planet keeps the original seed; others differ deterministically', () => {
    const s = { seed: 1234, planet: 'rubra' as const, homePlanet: 'verdania' as const };
    expect(planetSeed(s, 'verdania')).toBe(1234);
    expect(planetSeed(s, 'rubra')).not.toBe(1234);
    expect(planetSeed(s, 'rubra')).toBe(planetSeed(s, 'rubra'));
    expect(planetSeed({ seed: 5, planet: 'umbra' })).toBe(5); // never travelled: current = home
  });

  it('Helios Station has a deck to stand on and vacuum around it', () => {
    const g = new TerrainGenerator(1, 'helios');
    const c = g.generate(0, 0);
    const sp = g.findSpawnColumn();
    expect(sp.y).toBe(STATION_DECK + 1);
    const idx = (x: number, y: number, z: number) => x + z * 16 + y * 256;
    expect(c[idx(0, STATION_DECK - 1, 6)]).not.toBe(Block.Air);
    expect(g.generate(10, 10).every((b) => b === 0)).toBe(true);
  });
});
