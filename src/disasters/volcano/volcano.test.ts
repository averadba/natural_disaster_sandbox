import { describe, expect, it } from 'vitest';
import { Rng } from '../../core/rng';
import { generateWorld } from '../../engine/environment/generate';
import { rasterizeWorld } from '../../engine/environment/rasterize';
import { BUILDABLE_CONE_FRACTION, coneFraction } from '../../engine/terrain/volcano';
import { ashShare, eruptionRate } from '../../engine/volcanic/ashfall';
import { BOMB_STRIDE, Bombs } from '../../engine/volcanic/Bombs';
import { LavaFlow } from '../../engine/volcanic/LavaFlow';
import { PyroclasticFlow } from '../../engine/volcanic/PyroclasticFlow';
import { ashDamageIndex, ashLoad, blastDamageIndex } from '../../engine/volcanic/volcanicDamage';
import { environmentFor } from '../modules';
import { DEFAULT_ENVIRONMENT } from '../shared/environment';
import type { SimEvent } from '../types';
import { DEFAULT_VOLCANO_PARAMS, sanitizeVolcanoParams, VOLCANO_PRESETS, type VolcanoParams } from './params';
import { VolcanoSimulation } from './VolcanoSimulation';

const ENV = environmentFor('volcano', DEFAULT_ENVIRONMENT);
const N = 72;

function simulation(id: string, params: Partial<VolcanoParams> = {}, env = ENV): VolcanoSimulation {
  const preset = VOLCANO_PRESETS.find((p) => p.id === id);
  if (!preset) throw new Error(`No preset ${id}`);
  return new VolcanoSimulation(rasterizeWorld(generateWorld(env), N), { ...DEFAULT_VOLCANO_PARAMS, ...preset.params, ...params }, env, { debrisLimit: 100 });
}

function run(id: string, params: Partial<VolcanoParams> = {}, env = ENV) {
  const sim = simulation(id, params, env);
  sim.advance(sim.params.duration + 1);
  const metrics = sim.metrics();
  if (!metrics.volcano) throw new Error('No volcano metrics');
  return { sim, m: metrics, v: metrics.volcano };
}

const destroyed = (r: ReturnType<typeof run>) => r.m.damageStates[5];

describe('volcano terrain', () => {
  it('exists only for eruptions and leaves other worlds unchanged', () => {
    expect(environmentFor('tsunami', ENV).volcanoHeight).toBe(0);
    expect(ENV.volcanoHeight).toBeGreaterThan(0);
    expect(generateWorld(DEFAULT_ENVIRONMENT).volcano).toBeNull();
  });

  it.each(['coastal-city', 'residential', 'rural'] as const)('adds a cone with a crater and keeps buildings off it (%s)', (type) => {
    const w = generateWorld({ ...ENV, type });
    const v = w.volcano;
    if (!v) throw new Error('No volcano');
    const centre = w.terrain.height(v.x, v.z);
    const rim = w.terrain.height(v.x, v.z + v.craterRadius * 1.1);
    expect(rim).toBeGreaterThan(centre);
    expect(rim).toBeGreaterThan(0.6 * v.height);
    expect(w.buildings.length).toBeGreaterThan(0);
    for (const b of w.buildings) expect(coneFraction(v, b.x, b.z)).toBeGreaterThanOrEqual(BUILDABLE_CONE_FRACTION);
  });
});

describe('lava flow', () => {
  const n = 40;
  const slope = () => Float32Array.from({ length: n * n }, (_, k) => 0.2 * 10 * Math.floor(k / n));
  const flow = (viscosity: number, ground: Float32Array, water = 0, steps = 300) => {
    const lava = new LavaFlow({ n, dx: 10, viscosity, timeScale: 60 }, ground, new Float32Array(n * n));
    const depth = new Float32Array(n * n).fill(water);
    for (let i = 0; i < steps; i++) {
      if (i < 300) lava.erupt([30 * n + 20], 20 * 0.1 * 60);
      lava.step(0.1, depth);
    }
    let front = n;
    for (let k = 0; k < n * n; k++) if (lava.thickness(k) > 0.2) front = Math.min(front, Math.floor(k / n));
    return { lava, front };
  };

  it('runs downhill, conserves volume and stays finite', () => {
    const { lava, front } = flow(1e3, slope());
    expect(front).toBeLessThan(25);
    expect(Math.abs(lava.totalVolume() / lava.erupted - 1)).toBeLessThan(1e-3);
    expect(lava.h.every((h) => Number.isFinite(h) && h >= 0)).toBe(true);
  });

  it('runs less far when it is more viscous', () => {
    expect(flow(1e6, slope()).front).toBeGreaterThan(flow(1e3, slope()).front);
  });

  it('is quenched by water', () => {
    const solid = (l: LavaFlow) => l.solid.reduce((a, b) => a + b, 0);
    expect(solid(flow(1e5, slope(), 3, 1200).lava)).toBeGreaterThan(2 * solid(flow(1e5, slope(), 0, 1200).lava));
  });
});

describe('pyroclastic flow', () => {
  const n = 60;
  const release = (friction: number) => {
    const bed = Float32Array.from({ length: n * n }, (_, k) => Math.max(0, Math.floor(k / n) - 30) * 4);
    const pdc = new PyroclasticFlow(n, 12, friction);
    const vent = [49, 50, 51].flatMap((j) => [29, 30, 31].map((i) => j * n + i));
    for (let i = 0; i < 3000 && (i === 0 || pdc.active); i++) {
      if (i < 140) pdc.release(vent, 200_000 / 140);
      pdc.step(0.1, bed, () => false);
    }
    return pdc;
  };
  const area = (p: PyroclasticFlow) => p.touched.reduce((a, b) => a + b, 0);

  it('accelerates downslope and then comes to rest', () => {
    const pdc = release(0.08);
    expect(pdc.active).toBe(false);
    expect(pdc.peakSpeed).toBeGreaterThan(10);
    expect(pdc.peakSpeed).toBeLessThan(150);
    expect(pdc.touched[31 * n + 30]).toBe(1);
  });

  it('covers less ground when friction is higher', () => {
    expect(area(release(0.3))).toBeLessThan(area(release(0.05)));
  });
});

describe('ash and bombs', () => {
  it('links column height to magma flux like Mastin et al. (2009)', () => {
    expect(eruptionRate(0)).toBe(0);
    expect(2 * Math.pow(eruptionRate(20), 0.241)).toBeCloseTo(20, 6);
  });

  it('thins away from the vent and drifts downwind', () => {
    const v = generateWorld(ENV).volcano;
    if (!v) throw new Error('No volcano');
    const seaward = (d: number) => ashShare(v, 12, 0, v.x, v.z - d);
    expect(seaward(500)).toBeCloseTo(1, 1);
    expect(seaward(500)).toBeGreaterThan(seaward(900));
    expect(seaward(500)).toBeGreaterThan(ashShare(v, 12, 0, v.x, v.z + 500));
  });

  it('overloads weak roofs first and more when the ash is wet', () => {
    const dry = ashLoad(0.3, 1000);
    expect(dry).toBeCloseTo(2.94, 1);
    expect(ashDamageIndex(dry, 'wood', 1, 6)).toBeGreaterThan(ashDamageIndex(dry, 'reinforced-concrete', 1, 6));
    expect(ashDamageIndex(ashLoad(0.3, 1500), 'wood', 1, 6)).toBeGreaterThan(ashDamageIndex(dry, 'wood', 1, 6));
    expect(blastDamageIndex(0, 'wood', 1)).toBe(0);
  });

  it('lands every bomb it launches', () => {
    const bombs = new Bombs(new Rng('bombs'));
    let landed = 0;
    for (let i = 0; i < 20; i++) bombs.launch(0, 100, 0, 80);
    expect(bombs.data.length % BOMB_STRIDE).toBe(0);
    for (let i = 0; i < 1200; i++) bombs.step(0.05, { half: 5000, surface: () => 0, impact: () => landed++ });
    expect(landed).toBe(20);
  });
});

describe('sanitizeVolcanoParams', () => {
  it('leaves every preset unchanged and repairs bad values', () => {
    for (const p of VOLCANO_PRESETS) {
      const params = { ...DEFAULT_VOLCANO_PARAMS, ...p.params };
      expect(sanitizeVolcanoParams(params, ENV)).toEqual(params);
    }
    const bad = sanitizeVolcanoParams({ ...DEFAULT_VOLCANO_PARAMS, plumeHeight: Number.NaN, pdcCount: 99, lavaViscosity: -4 }, ENV);
    expect([bad.plumeHeight, bad.pdcCount, bad.lavaViscosity]).toEqual([DEFAULT_VOLCANO_PARAMS.plumeHeight, 3, 2]);
  });
});

describe('eruption scenarios', () => {
  it('is deterministic and starts quiet', () => {
    const a = simulation('full-eruption');
    const b = simulation('full-eruption');
    expect(a.metrics().volcano?.columnHeight).toBe(0);
    a.advance(260);
    for (let i = 0; i < 26; i++) b.advance(10);
    expect(b.metrics()).toEqual(a.metrics());
  }, 60_000);

  it('runs a full eruption through its stages', () => {
    const sim = simulation('full-eruption');
    const events: SimEvent[] = [];
    for (let t = 0; t < sim.params.duration + 1; t += 10) {
      sim.advance(10);
      events.push(...sim.snapshot().events);
    }
    const labels = events.flatMap((e) => (e.type === 'phase' ? [e.label] : []));
    expect(labels).toContain('Eruption begins');
    expect(labels.some((l) => /pyroclastic/i.test(l))).toBe(true);
    const v = sim.metrics().volcano;
    expect(v?.lavaArea).toBeGreaterThan(0);
    expect(v?.pdcArea).toBeGreaterThan(0);
    expect(v?.townAsh).toBeGreaterThan(0.02);
    expect(v?.bombsLanded).toBeGreaterThan(100);
  }, 60_000);

  it('makes lava the main hazard of the lava scenarios', () => {
    const flood = run('lava-flood');
    const calm = run('strombolian');
    expect(flood.v.damagedBy.lava).toBeGreaterThan(calm.v.damagedBy.lava);
    expect(destroyed(flood)).toBeGreaterThan(4 * destroyed(calm));
    expect(flood.v.pdcArea).toBe(0);
    expect(Math.abs(flood.sim.lava.totalVolume() / flood.sim.lava.erupted - 1)).toBeLessThan(1e-3);
  }, 60_000);

  it('makes ash damage depend on where the wind blows', () => {
    const town = run('ash-burial');
    const inland = run('ash-burial', { windHeading: 180 });
    expect(town.v.townAsh).toBeGreaterThan(2 * inland.v.townAsh);
    expect(town.v.damagedBy.ash).toBeGreaterThan(inland.v.damagedBy.ash);
  }, 60_000);

  it('sends larger pyroclastic flows farther', () => {
    expect(run('plinian').v.pdcArea).toBeGreaterThan(1.3 * run('full-eruption').v.pdcArea);
  }, 60_000);

  it('floods land only in the mudflow scenario', () => {
    const lahar = run('lahar');
    expect(lahar.m.peakFloodedArea).toBeGreaterThan(50_000);
    expect(lahar.v.laharActive).toBe(true);
    expect(run('vulcanian').m.peakFloodedArea).toBeLessThan(5_000);
  }, 60_000);

  it.each(['residential', 'rural'] as const)('stays stable in the %s environment', (type) => {
    const { sim, m } = run('full-eruption', { laharVolume: 250 }, { ...ENV, type });
    for (const field of [sim.lava.h, sim.solver.h, sim.pyroclastic.h]) expect(field.every((x) => x >= 0 && x < 200)).toBe(true);
    expect(m.damageStates.reduce((a, b) => a + b, 0)).toBe(m.buildingsTotal);
  }, 60_000);
});
