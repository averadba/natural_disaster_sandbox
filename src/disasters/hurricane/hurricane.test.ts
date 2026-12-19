import { beforeAll, describe, expect, it } from 'vitest';
import { generateWorld } from '../../engine/environment/generate';
import { rasterizeWorld } from '../../engine/environment/rasterize';
import { treeCriticalGust, windDamageIndex } from '../../engine/damage/windDamage';
import { DEFAULT_ENVIRONMENT } from '../shared/environment';
import type { SimEvent } from '../types';
import { HurricaneSimulation } from './HurricaneSimulation';
import { DEFAULT_HURRICANE_PARAMS, HURRICANE_PRESETS, sanitizeHurricaneParams, type HurricaneParams } from './params';
import { Storm, stormCategory, surgeShare } from './storm';

const storm = (p: Partial<HurricaneParams> = {}) => new Storm({ ...DEFAULT_HURRICANE_PARAMS, ...p });

describe('storm model', () => {
  it('classifies winds on the Saffir–Simpson scale', () => {
    expect([20, 33, 43, 50, 58, 70].map(stormCategory)).toEqual(['Tropical storm', 'Category 1', 'Category 2', 'Category 3', 'Category 4', 'Category 5']);
  });

  it('peaks near the configured wind at the right-hand eyewall, blowing onshore', () => {
    const s = storm();
    const c = s.at(s.closestTime);
    expect(Math.abs(c.windSpeed - DEFAULT_HURRICANE_PARAMS.maxWind)).toBeLessThan(2);
    expect(c.windZ).toBeGreaterThan(0.9 * c.windSpeed);
  });

  it('blows offshore and lowers the sea on the left of the track', () => {
    const s = storm({ trackOffset: -35, surgeHeight: 6, tideLevel: 0 });
    const c = s.at(s.closestTime);
    expect(c.windZ).toBeLessThan(0);
    expect(c.seaLevel).toBeLessThan(-0.5);
    expect(surgeShare(1)).toBe(1);
  });

  it('goes calm inside the eye and reverses the wind afterwards', () => {
    const s = storm({ trackOffset: 0 });
    const before = s.at(s.timeAt(-1));
    const after = s.at(s.timeAt(1));
    expect(s.at(s.closestTime).windSpeed).toBeLessThan(3);
    expect(before.windSpeed).toBeGreaterThan(40);
    expect(after.windSpeed).toBeGreaterThan(40);
    expect(Math.sign(after.windX)).toBe(-Math.sign(before.windX));
  });

  it('starts from still conditions', () => {
    const c = storm().at(0);
    expect([c.windSpeed, c.seaLevel, c.rainRate, c.waveHeight]).toEqual([0, 0, 0, 0]);
  });

  it('drives waves with the requested significant height', () => {
    const s = storm();
    const f = s.createWaveForcing(9.81, 40, 'x');
    // The peak lasts only a few waves, so average over many phases along the boundary.
    let sum = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) sum += f(i * 37, s.closestTime) ** 2;
    const hs = 4 * Math.sqrt(sum / N);
    expect(Math.abs(hs - s.at(s.closestTime).waveHeight)).toBeLessThan(0.15 * hs);
  });
});

describe('wind damage', () => {
  it('spares structures in weak wind and grows with gusts', () => {
    expect(windDamageIndex(30, 62, 10)).toBe(0);
    expect(windDamageIndex(90, 62, 10)).toBeGreaterThan(windDamageIndex(70, 62, 10));
    expect(windDamageIndex(200, 62, 10)).toBeLessThanOrEqual(0.95);
    expect(treeCriticalGust(20, 1)).toBeLessThan(treeCriticalGust(8, 1));
  });
});

describe('sanitizeHurricaneParams', () => {
  it('clamps ranges, repairs non-finite values and limits waves by depth', () => {
    const p = sanitizeHurricaneParams({ ...DEFAULT_HURRICANE_PARAMS, maxWind: 500, forwardSpeed: 0, rainRate: NaN, waveHeight: 10 }, { ...DEFAULT_ENVIRONMENT, waterDepth: 12 });
    expect(p.maxWind).toBe(85);
    expect(p.forwardSpeed).toBe(2);
    expect(p.rainRate).toBe(DEFAULT_HURRICANE_PARAMS.rainRate);
    expect(p.waveHeight).toBeCloseTo(4.8);
  });

  it('leaves every scenario unchanged, so descriptions match what runs', () => {
    for (const preset of HURRICANE_PRESETS) {
      const p = { ...DEFAULT_HURRICANE_PARAMS, ...preset.params };
      expect(sanitizeHurricaneParams(p, DEFAULT_ENVIRONMENT)).toEqual(p);
    }
  });
});

describe('hurricane scenarios', () => {
  const run = (id: string) => {
    const preset = HURRICANE_PRESETS.find((p) => p.id === id);
    if (!preset) throw new Error(id);
    const env = { ...DEFAULT_ENVIRONMENT, ...preset.environment };
    const params = { ...DEFAULT_HURRICANE_PARAMS, ...preset.params };
    const sim = new HurricaneSimulation(rasterizeWorld(generateWorld(env), 80), params, env, { debrisLimit: 200 });
    const events: SimEvent[] = [];
    for (let t = 0; t < params.duration + 1; t += 10) {
      sim.advance(10);
      events.push(...sim.snapshot().events);
    }
    for (const h of sim.solver.h) if (!(h >= 0 && h < 100)) throw new Error(`unstable depth ${h}`);
    return { m: sim.metrics(), events };
  };
  const results = new Map<string, ReturnType<typeof run>>();
  beforeAll(() => {
    for (const p of HURRICANE_PRESETS) results.set(p.id, run(p.id));
  }, 120_000);
  const get = (id: string) => results.get(id) as ReturnType<typeof run>;

  it('stays stable and completes for every scenario', () => {
    for (const p of HURRICANE_PRESETS) expect(get(p.id).events.some((e) => e.type === 'completed')).toBe(true);
  });

  it('causes more harm as the category rises', () => {
    const [a, b, c] = ['category-1', 'category-3', 'category-5'].map((id) => get(id).m);
    expect(b.peakFloodedArea).toBeGreaterThan(a.peakFloodedArea);
    expect(c.peakFloodedArea).toBeGreaterThan(b.peakFloodedArea);
    expect(a.buildingsDestroyed).toBe(0);
    expect(c.buildingsDestroyed).toBeGreaterThan(b.buildingsDestroyed);
    expect(c.treesUprooted).toBeGreaterThan(b.treesUprooted);
  });

  it('floods more at high tide and less behind a seawall', () => {
    const base = get('category-3').m.peakFloodedArea;
    expect(get('high-tide').m.peakFloodedArea).toBeGreaterThan(base);
    expect(get('seawall').m.peakFloodedArea).toBeLessThan(base);
  });

  it('floods widely from rain alone without sea reach inflating the numbers', () => {
    const rain = get('slow-rainmaker').m;
    expect(rain.storm?.rainTotal).toBeGreaterThan(2 * (get('category-3').m.storm?.rainTotal ?? 0));
    expect(rain.peakFloodedArea).toBeGreaterThan(get('category-1').m.peakFloodedArea);
    expect(rain.buildingsDestroyed).toBe(0);
  });

  it('announces the eye only when it passes overhead', () => {
    const labels = (id: string) => get(id).events.flatMap((e) => (e.type === 'phase' ? [e.label] : []));
    expect(labels('eye-overhead').some((l) => l.startsWith('Eye overhead'))).toBe(true);
    expect(labels('category-3').some((l) => l.startsWith('Eye overhead'))).toBe(false);
  });
});
