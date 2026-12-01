import { describe, expect, it } from 'vitest';
import { atLeast, postWanted, recommendedShaderLevel, resolveFeatures } from './config';
import { ShaderGovernor } from './governor';

describe('shader pack configuration', () => {
  it('levels unlock effects cumulatively and Off disables everything', () => {
    const off = resolveFeatures({ level: 'off', toggles: {} }, false);
    expect(Object.values(off.on).some(Boolean)).toBe(false);
    const lite = resolveFeatures({ level: 'lite', toggles: {} }, false);
    expect(lite.on.water && lite.on.grading && lite.on.fog).toBe(true);
    expect(lite.on.bloom || lite.on.shadows || lite.on.detail).toBe(false);
    const fancy = resolveFeatures({ level: 'fancy', toggles: {} }, false);
    expect(fancy.on.bloom && fancy.on.shadows && fancy.on.godrays).toBe(true);
    expect(fancy.on.detail).toBe(false);
    const ultra = resolveFeatures({ level: 'ultra', toggles: {} }, false);
    expect(ultra.on.detail && ultra.on.clouds).toBe(true);
    expect(ultra.on.ao || ultra.on.lens).toBe(false);
    const cine = resolveFeatures({ level: 'cinematic', toggles: {} }, false);
    expect(cine.on.ao && cine.on.lens && cine.on.detail && cine.on.variation && postWanted(cine)).toBe(true);
    expect(atLeast('cinematic', 'ultra') && !atLeast('fancy', 'ultra')).toBe(true);
    const max = resolveFeatures({ level: 'max', toggles: {} }, false);
    expect(max.on.reflect && max.on.skyart && max.on.ao && max.on.lens).toBe(true);
    expect(cine.on.reflect || cine.on.skyart).toBe(false);
  });

  it('players can switch individual effects off; touch devices skip light shafts by default', () => {
    const f = resolveFeatures({ level: 'fancy', toggles: { bloom: false, water: false } }, true);
    expect(f.on.bloom).toBe(false);
    expect(f.on.water).toBe(false);
    expect(f.on.godrays).toBe(false);
    expect(resolveFeatures({ level: 'fancy', toggles: { godrays: true } }, true).on.godrays).toBe(true);
  });

  it('recommends Lite for iPad / touch / software GPUs and Fancy for strong desktops', () => {
    expect(recommendedShaderLevel({ touch: true, recommended: 'low', gpu: 'Apple GPU' })).toBe('lite');
    expect(recommendedShaderLevel({ touch: false, recommended: 'low', gpu: 'SwiftShader' })).toBe('lite');
    expect(recommendedShaderLevel({ touch: false, recommended: 'high', gpu: 'NVIDIA' })).toBe('fancy');
    expect(recommendedShaderLevel({ touch: false, recommended: 'ultra', gpu: 'NVIDIA' })).not.toBe('cinematic');
  });

  it('the governor turns off the most expensive effect after sustained low FPS, never while resolution can still drop', () => {
    const g = new ShaderGovernor();
    let f = resolveFeatures({ level: 'ultra', toggles: {} }, false);
    // Resolution not at minimum yet: no change.
    for (let i = 0; i < 10; i++) expect(g.check(10, 60, false, f, 1)).toBeNull();
    const off: string[] = [];
    for (let i = 0; i < 60; i++) {
      const e = g.check(10, 60, true, f, 1);
      if (e) { off.push(e); f = resolveFeatures({ level: 'ultra', toggles: {} }, false, g.disabled); }
    }
    expect(off[0]).toBe('godrays');
    expect(off).toContain('shadows');
    // Cheap Lite effects are never removed by the governor.
    expect(f.on.water && f.on.grading).toBe(true);
    g.reset();
    expect(g.disabled.size).toBe(0);
  });
});
