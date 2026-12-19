import { describe, expect, it } from 'vitest';
import { generateWorld } from './generate';
import { rasterizeWorld } from './rasterize';
import { DEFAULT_ENVIRONMENT } from '../../disasters/shared/environment';
import type { EnvironmentConfig } from './types';

const cfg = (over: Partial<EnvironmentConfig> = {}): EnvironmentConfig => ({ ...DEFAULT_ENVIRONMENT, ...over });

describe('procedural environments', () => {
  it('reproduces the same coastal city for the same seed', () => {
    const a = generateWorld(cfg());
    const b = generateWorld(cfg());
    expect(a.buildings.length).toBeGreaterThan(50);
    expect(a.buildings).toEqual(b.buildings);
    expect(a.trees).toEqual(b.trees);
    expect(a.vehicles).toEqual(b.vehicles);
  });

  it('produces a different layout for a different seed', () => {
    const a = generateWorld(cfg({ seed: 'alpha' }));
    const b = generateWorld(cfg({ seed: 'beta' }));
    expect(a.buildings.map((x) => x.x)).not.toEqual(b.buildings.map((x) => x.x));
  });

  it('places all buildings on dry land inside the domain', () => {
    const w = generateWorld(cfg());
    for (const b of w.buildings) {
      expect(Math.abs(b.x)).toBeLessThan(w.size / 2);
      expect(Math.abs(b.z)).toBeLessThan(w.size / 2);
      expect(w.terrain.height(b.x, b.z)).toBeGreaterThan(0);
      expect(b.h).toBeGreaterThan(0);
    }
  });

  it('has ocean offshore and rising land inland', () => {
    const w = generateWorld(cfg());
    expect(w.terrain.height(0, -780)).toBeLessThan(-20);
    expect(w.terrain.height(0, 600)).toBeGreaterThan(1);
  });

  it('scales building count with density', () => {
    const lo = generateWorld(cfg({ buildingDensity: 0 }));
    const hi = generateWorld(cfg({ buildingDensity: 1 }));
    expect(hi.buildings.length).toBeGreaterThan(lo.buildings.length);
  });

  it('generates residential and rural environments', () => {
    for (const type of ['residential', 'rural'] as const) {
      const w = generateWorld(cfg({ type }));
      expect(w.buildings.length).toBeGreaterThan(10);
      expect(generateWorld(cfg({ type })).buildings).toEqual(w.buildings);
    }
  });

  it('rejects unimplemented environments', () => {
    expect(() => generateWorld(cfg({ type: 'industrial-port' }))).toThrow();
  });

  it('handles steep terrain', () => {
    const w = generateWorld(cfg({ coastalSlope: 0.06, terrainElevation: 40 }));
    expect(w.terrain.height(0, 700)).toBeGreaterThan(30);
  });
});

describe('rasterization', () => {
  it('produces consistent grid arrays', () => {
    const w = generateWorld(cfg());
    const s = rasterizeWorld(w, 96);
    expect(s.bed.length).toBe(96 * 96);
    expect(s.grid.dx).toBeCloseTo(w.size / 96);
    expect(s.buildings.length).toBe(w.buildings.length);
    for (const b of s.buildings) {
      expect(b.cells.length).toBeGreaterThan(0);
      expect(b.capacity).toBeGreaterThan(0);
    }
  });

  it('raises the bed along a continuous seawall when barriers are enabled', () => {
    const w = generateWorld(cfg({ barriers: true, barrierHeight: 8 }));
    const s = rasterizeWorld(w, 120);
    const n = 120;
    // Every column must contain at least one barrier cell (no gaps along the coast).
    for (let i = 0; i < n; i++) {
      let found = false;
      for (let j = 0; j < n; j++) if (s.barrierMask[j * n + i]) found = true;
      expect(found).toBe(true);
    }
  });
});
