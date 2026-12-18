import { describe, expect, it } from 'vitest';
import { computeMetrics, toSeriesPoint } from './metrics';
import type { SimBuilding } from '../environment/rasterize';

function setup(n: number) {
  const N = n * n;
  return {
    time: 10,
    n,
    dx: 10,
    bed: new Float32Array(N).fill(1),
    h: new Float32Array(N),
    speed: new Float32Array(N),
    land: new Uint8Array(N).fill(1),
    block: new Float32Array(N),
    shoreDist: new Float32Array(N),
    zone: new Uint8Array(N).fill(1),
    buildings: [] as SimBuilding[],
    buildingDamage: new Float32Array(0),
    buildingWet: new Uint8Array(0),
    treeState: new Uint8Array([0, 1, 2]),
    vehicleState: new Uint8Array([0, 1]),
    debrisGenerated: 5,
    debrisActive: 4,
    frontThreshold: 0.6,
  };
}

describe('computeMetrics', () => {
  it('derives flooded area, depth statistics and inland distance from cell state', () => {
    const inp = setup(4);
    // Two wet cells: depth 1 m and 3 m, at 50 m and 120 m inland.
    inp.h[5] = 1;
    inp.shoreDist[5] = 50;
    inp.speed[5] = 2;
    inp.h[6] = 3;
    inp.shoreDist[6] = 120;
    inp.speed[6] = 4;
    inp.h[7] = 0.05; // below wet threshold
    const m = computeMetrics(inp);
    expect(m.floodedArea).toBe(200);
    expect(m.landArea).toBe(1600);
    expect(m.floodedPct).toBeCloseTo(12.5);
    expect(m.maxDepth).toBe(3);
    expect(m.avgDepth).toBe(2);
    expect(m.maxInland).toBe(120);
    expect(m.maxVelocity).toBe(4);
    expect(m.meanVelocity).toBe(3);
    expect(m.landVolume).toBe(400);
    expect(m.treesAffected).toBe(2);
    expect(m.treesUprooted).toBe(1);
    expect(m.vehiclesDisplaced).toBe(1);
  });

  it('counts building damage states, types and materials', () => {
    const inp = setup(4);
    const mk = (typeIndex: number, materialIndex: number): SimBuilding => ({ id: 0, typeIndex, materialIndex, capacity: 50, height: 10, area: 100, x: 0, z: 0, cells: Int32Array.from([0]), samples: Int32Array.from([1]), solid: true });
    inp.buildings = [mk(0, 3), mk(3, 0), mk(3, 0)];
    inp.buildingDamage = new Float32Array([0, 0.4, 0.95]);
    inp.buildingWet = new Uint8Array([1, 1, 1]);
    const m = computeMetrics(inp);
    expect(m.damageStates).toEqual([1, 0, 0, 1, 0, 1]);
    expect(m.buildingsDestroyed).toBe(1);
    expect(m.buildingsUndamaged).toBe(1);
    expect(m.buildingsAffected).toBe(3);
    expect(m.damageByType[3][5]).toBe(1);
    expect(m.damageByMaterial[0][3]).toBe(1);
  });

  it('tracks peaks across calls and excludes solid cells from land area', () => {
    const inp = setup(4);
    inp.block[0] = 1;
    inp.h[1] = 2;
    const first = computeMetrics(inp);
    expect(first.landArea).toBe(1500);
    inp.h[1] = 0;
    const second = computeMetrics({ ...inp, previous: first });
    expect(second.floodedArea).toBe(0);
    expect(second.peakFloodedArea).toBe(100);
    expect(second.peakMaxDepth).toBe(2);
    expect(toSeriesPoint(first).floodedArea).toBeCloseTo(0.01);
  });
});
