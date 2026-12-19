import { describe, expect, it } from 'vitest';
import { ShallowWaterSolver, initialStillWater } from './ShallowWaterSolver';

function basin(n: number, bedFn: (i: number, j: number) => number) {
  const bed = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) bed[j * n + i] = bedFn(i, j);
  const manning = new Float32Array(n * n).fill(0.02);
  const block = new Float32Array(n * n);
  return { bed, manning, block };
}

const noForcing = () => 0;

describe('ShallowWaterSolver', () => {
  it('keeps a lake at rest (well-balanced) over uneven terrain', () => {
    const n = 40;
    const { bed, manning, block } = basin(n, (i, j) => -5 + 2 * Math.sin(i / 3) * Math.cos(j / 4));
    // Raise the boundary so there is no inflow: wall-like (restDepth at row 0 from initial depth).
    const h0 = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) h0[k] = Math.max(0, -bed[k]);
    const s = new ShallowWaterSolver({ n, dx: 10 }, bed, manning, block, h0);
    for (let t = 0; t < 200; t++) s.step(0.2, noForcing);
    let maxEta = 0;
    for (let k = 0; k < n * n; k++) if (s.h[k] > 0) maxEta = Math.max(maxEta, Math.abs(s.bed[k] + s.h[k]));
    expect(maxEta).toBeLessThan(1e-3);
  });

  it('conserves mass in a closed basin dam-break and never produces negative depth', () => {
    const n = 50;
    const { bed, manning, block } = basin(n, (i) => (i > 40 ? 3 : 0.5)); // land everywhere (no radiating boundaries)
    const h0 = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < 15; i++) h0[j * n + i] = 4;
    const s = new ShallowWaterSolver({ n, dx: 5 }, bed, manning, block, new Float32Array(n * n));
    s.h.set(h0);
    const v0 = s.totalVolume();
    const dt = ShallowWaterSolver.stableTimeStep(5, 5);
    for (let t = 0; t < 600; t++) s.step(dt, noForcing);
    const v1 = s.totalVolume();
    expect(Math.abs(v1 - v0) / v0).toBeLessThan(1e-4);
    for (let k = 0; k < n * n; k++) {
      expect(s.h[k]).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(s.h[k])).toBe(true);
    }
    // Water spread right but could not climb the 3 m step beyond i = 40 (only 4 m column released).
    let spread = 0;
    for (let i = 15; i < 40; i++) spread += s.h[25 * n + i];
    expect(spread).toBeGreaterThan(1);
  });

  it('blocks flow through solid cells', () => {
    const n = 30;
    const { bed, manning, block } = basin(n, () => 0.5);
    for (let j = 0; j < n; j++) block[j * n + 15] = 1;
    const s = new ShallowWaterSolver({ n, dx: 5 }, bed, manning, block, new Float32Array(n * n));
    for (let j = 0; j < n; j++) for (let i = 0; i < 10; i++) s.h[j * n + i] = 3;
    for (let t = 0; t < 400; t++) s.step(0.2, noForcing);
    let beyond = 0;
    for (let j = 0; j < n; j++) for (let i = 16; i < n; i++) beyond += s.h[j * n + i];
    expect(beyond).toBe(0);
  });

  it('fills only depressions connected to the sea initially', () => {
    const n = 20;
    const { bed, block } = basin(n, (i, j) => (j < 5 ? -10 : j === 12 && i === 10 ? -2 : 2));
    const h = initialStillWater(n, bed, block);
    expect(h[0]).toBeCloseTo(10);
    expect(h[12 * n + 10]).toBe(0);
  });

  it('settles at the imposed sea level instead of overshooting it', () => {
    const n = 20;
    const bed = new Float32Array(n * n).fill(-10);
    const zero = new Float32Array(n * n);
    const s = new ShallowWaterSolver({ n, dx: 20 }, bed, new Float32Array(n * n).fill(0.03), zero, new Float32Array(n * n).fill(10));
    s.seaLevel = 2;
    for (let i = 0; i < 4000; i++) s.step(0.3, () => 0);
    for (let k = 0; k < n * n; k++) expect(Math.abs(s.eta(k) - 2)).toBeLessThan(0.02);
  });

  it('piles water up downwind under wind stress', () => {
    const n = 20;
    const bed = new Float32Array(n * n).fill(-2);
    // Solid first row and columns close the basin so only wind can tilt the surface.
    const block = new Float32Array(n * n);
    for (let i = 0; i < n; i++) block[i] = block[i * n] = block[i * n + n - 1] = 1;
    const s = new ShallowWaterSolver({ n, dx: 20 }, bed, new Float32Array(n * n).fill(0.03), block, new Float32Array(n * n).fill(2));
    s.windStressZ = 0.005;
    for (let i = 0; i < 4000; i++) s.step(0.5, () => 0);
    const slope = (s.eta((n - 1) * n + 10) - s.eta(n + 10)) / (18 * 20);
    expect(slope).toBeCloseTo(0.005 / (9.81 * 2), 4);
  });

  it('admits an incoming wave through the offshore boundary', () => {
    const n = 40;
    const { bed, manning, block } = basin(n, (_i, j) => -20 + j * 0.8);
    const h0 = initialStillWater(n, bed, block);
    const s = new ShallowWaterSolver({ n, dx: 10 }, bed, manning, block, h0);
    const v0 = s.totalVolume();
    const forcing = (_x: number, t: number) => (t < 40 ? 2 * Math.sin((Math.PI * t) / 40) : 0);
    for (let t = 0; t < 200; t++) s.step(0.2, forcing);
    expect(s.totalVolume()).toBeGreaterThan(v0);
  });
});
