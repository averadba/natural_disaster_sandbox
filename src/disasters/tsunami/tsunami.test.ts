import { describe, expect, it } from 'vitest';
import { generateWorld } from '../../engine/environment/generate';
import { rasterizeWorld } from '../../engine/environment/rasterize';
import { DEFAULT_ENVIRONMENT } from '../shared/environment';
import { DEFAULT_TSUNAMI_PARAMS, sanitizeTsunamiParams, type TsunamiParams } from './params';
import { TsunamiSimulation } from './TsunamiSimulation';
import type { EnvironmentConfig } from '../../engine/environment/types';

const N = 80;
function run(p: Partial<TsunamiParams>, env: Partial<EnvironmentConfig> = {}, seconds = 240) {
  const e = { ...DEFAULT_ENVIRONMENT, ...env };
  const world = rasterizeWorld(generateWorld(e), N);
  const params = sanitizeTsunamiParams({ ...DEFAULT_TSUNAMI_PARAMS, ...p }, e);
  const sim = new TsunamiSimulation(world, params, e, { debrisLimit: 300 });
  for (let t = 0; t < seconds; t += 5) sim.advance(5);
  return sim;
}

describe('tsunami simulation', () => {
  it('initialises with a stable time step and still ocean', () => {
    const e = DEFAULT_ENVIRONMENT;
    const world = rasterizeWorld(generateWorld(e), N);
    const sim = new TsunamiSimulation(world, DEFAULT_TSUNAMI_PARAMS, e, { debrisLimit: 100 });
    expect(sim.dt).toBeGreaterThan(0.05);
    expect(sim.dt).toBeLessThanOrEqual(0.5);
    expect(sim.time).toBe(0);
    const m = sim.metrics();
    expect(m.floodedArea).toBe(0);
    expect(m.buildingsDestroyed).toBe(0);
  });

  it('zero-amplitude waves leave the coast essentially dry', () => {
    const sim = run({ waveHeight: 0, turbulence: 0, drawback: 0, waveCount: 1 }, {}, 200);
    const m = sim.metrics();
    expect(m.maxInland).toBeLessThan(60);
    expect(m.buildingsDestroyed).toBe(0);
  });

  it('a major tsunami floods land inland and damages buildings', () => {
    const sim = run({ waveHeight: 8, waveCount: 1, offshoreDistance: 0 }, {}, 200);
    const m = sim.metrics();
    expect(m.peakFloodedArea).toBeGreaterThan(10000);
    expect(m.peakInland).toBeGreaterThan(50);
    expect(m.buildingsAffected).toBeGreaterThan(0);
    expect(Number.isFinite(m.maxDepth)).toBe(true);
  });

  it('remains numerically stable at the upper amplitude bound on steep terrain', () => {
    const sim = run({ waveHeight: 24, waveCount: 2, waveInterval: 60, turbulence: 1, offshoreDistance: 0 }, { coastalSlope: 0.06, terrainElevation: 40 }, 200);
    for (let k = 0; k < sim.solver.h.length; k++) {
      expect(Number.isFinite(sim.solver.h[k])).toBe(true);
      expect(sim.solver.h[k]).toBeGreaterThanOrEqual(0);
    }
  });

  it('larger waves flood more than smaller waves', () => {
    const small = run({ waveHeight: 2, waveCount: 1, offshoreDistance: 0 }, {}, 160).metrics();
    const big = run({ waveHeight: 10, waveCount: 1, offshoreDistance: 0 }, {}, 160).metrics();
    expect(big.peakFloodedArea).toBeGreaterThan(small.peakFloodedArea);
  });

  it('emits wave events for each wave in a multi-wave train', () => {
    const sim = run({ waveHeight: 3, waveCount: 3, waveInterval: 50, offshoreDistance: 0 }, {}, 0);
    const events: string[] = [];
    for (let t = 0; t < 260; t += 5) {
      sim.advance(5);
      for (const e of sim.snapshot().events) events.push(e.type);
    }
    expect(events.filter((e) => e === 'wave').length).toBe(3);
  });

  it('is deterministic across repeated runs (reset reproducibility)', () => {
    const a = run({ waveHeight: 6, offshoreDistance: 0 }, {}, 120);
    const b = run({ waveHeight: 6, offshoreDistance: 0 }, {}, 120);
    expect(Array.from(a.solver.h)).toEqual(Array.from(b.solver.h));
    expect(Array.from(a.buildingDamage)).toEqual(Array.from(b.buildingDamage));
  });

  it('caps wave height relative to water depth', () => {
    const p = sanitizeTsunamiParams({ ...DEFAULT_TSUNAMI_PARAMS, waveHeight: 24 }, { ...DEFAULT_ENVIRONMENT, waterDepth: 20 });
    expect(p.waveHeight).toBeLessThanOrEqual(12);
  });

  it('snapshot exposes packed fields with the right sizes', () => {
    const sim = run({ waveHeight: 4 }, {}, 10);
    const s = sim.snapshot();
    expect(s.field.length).toBe(N * N * 4);
    expect(s.buildingDamage.length).toBe(sim.world.buildings.length);
  });

  it('a tall seawall reduces flooding compared to an open coast', () => {
    const open = run({ waveHeight: 5, waveCount: 1, offshoreDistance: 0 }, { barriers: false }, 160).metrics();
    const walled = run({ waveHeight: 5, waveCount: 1, offshoreDistance: 0 }, { barriers: true, barrierHeight: 14 }, 160).metrics();
    expect(walled.peakFloodedArea).toBeLessThan(open.peakFloodedArea);
  });
});
