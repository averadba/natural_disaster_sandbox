import type { BuildingType, MaterialType, VolcanoShape, World } from './types';
import { BUILDING_TYPES, MATERIALS } from './types';
import { buildingCapacity, treeCapacity } from '../damage/damageModel';

export interface SimGrid {
  /** Cells per side. */
  n: number;
  /** Domain edge length (m). */
  size: number;
  /** Cell size (m). */
  dx: number;
}

export interface SimBuilding {
  id: number;
  typeIndex: number;
  materialIndex: number;
  capacity: number;
  height: number;
  area: number;
  x: number;
  z: number;
  /** Cells covered by the footprint (or the nearest cell for small buildings). */
  cells: Int32Array;
  /** Cells to sample for local flow conditions (footprint ring). */
  samples: Int32Array;
  /** Whether the footprint cells are treated as solid flow obstacles. */
  solid: boolean;
}

export interface SimTree {
  id: number;
  cell: number;
  x: number;
  z: number;
  height: number;
  capacity: number;
}

export interface SimVehicle {
  id: number;
  cell: number;
  x: number;
  z: number;
  yaw: number;
}

/** Serializable (structured-clone friendly) world description consumed by simulation engines. */
export interface SimWorld {
  grid: SimGrid;
  /** Ground elevation without barriers (m). */
  terrain: Float32Array;
  /** Effective bed elevation including barriers (m). */
  bed: Float32Array;
  /** Manning roughness coefficient n (s/m^(1/3)). */
  manning: Float32Array;
  /** Obstruction fraction 0..1 (≥ 0.95 is treated as a solid wall). */
  block: Float32Array;
  /** Index of the building occupying a cell, or -1. */
  cellBuilding: Int32Array;
  /** Signed distance from shoreline (m). */
  shoreDist: Float32Array;
  /** 1 if the cell is dry land at rest. */
  land: Uint8Array;
  /** Impact zone index (see ZONES). */
  zone: Uint8Array;
  barrierMask: Uint8Array;
  buildings: SimBuilding[];
  trees: SimTree[];
  vehicles: SimVehicle[];
  volcano: VolcanoShape | null;
}

export const ZONES = [
  { name: 'Offshore', min: -Infinity, max: 0 },
  { name: 'Shorefront (0–150 m)', min: 0, max: 150 },
  { name: 'Near inland (150–400 m)', min: 150, max: 400 },
  { name: 'Inland (400–700 m)', min: 400, max: 700 },
  { name: 'Far inland (>700 m)', min: 700, max: Infinity },
] as const;

export function zoneOf(shoreDist: number): number {
  for (let i = 0; i < ZONES.length; i++) if (shoreDist >= ZONES[i].min && shoreDist < ZONES[i].max) return i;
  return ZONES.length - 1;
}

const BASE_MANNING: Record<string, number> = { sand: 0.025, grass: 0.035, urban: 0.016, soil: 0.03 };

export function makeGrid(n: number, size: number): SimGrid {
  return { n, size, dx: size / n };
}

export function cellCenter(grid: SimGrid, i: number, j: number): [number, number] {
  return [-grid.size / 2 + (i + 0.5) * grid.dx, -grid.size / 2 + (j + 0.5) * grid.dx];
}

export function cellIndexAt(grid: SimGrid, x: number, z: number): number {
  const i = Math.min(grid.n - 1, Math.max(0, Math.floor((x + grid.size / 2) / grid.dx)));
  const j = Math.min(grid.n - 1, Math.max(0, Math.floor((z + grid.size / 2) / grid.dx)));
  return j * grid.n + i;
}

/** Rasterises a procedural world onto the simulation grid. */
export function rasterizeWorld(world: World, n: number): SimWorld {
  const grid = makeGrid(n, world.size);
  const N = n * n;
  const terrain = new Float32Array(N);
  const bed = new Float32Array(N);
  const manning = new Float32Array(N);
  const block = new Float32Array(N);
  const cellBuilding = new Int32Array(N).fill(-1);
  const shoreDist = new Float32Array(N);
  const land = new Uint8Array(N);
  const zone = new Uint8Array(N);
  const barrierMask = new Uint8Array(N);
  const cfg = world.config;
  const baseN = (BASE_MANNING[cfg.surfaceType] ?? 0.03) * cfg.surfaceFriction;

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [x, z] = cellCenter(grid, i, j);
      const k = j * n + i;
      // Average 5 samples so narrow features (canal) survive coarse grids.
      const q = grid.dx * 0.3;
      const t = world.terrain;
      const h = (t.height(x, z) * 2 + t.height(x - q, z) + t.height(x + q, z) + t.height(x, z - q) + t.height(x, z + q)) / 6;
      terrain[k] = h;
      bed[k] = h;
      shoreDist[k] = t.shoreDistance(x, z);
      land[k] = h > 0 ? 1 : 0;
      zone[k] = zoneOf(shoreDist[k]);
      manning[k] = h < 0 ? 0.025 : baseN;
    }
  }

  // Seawalls: rasterise each segment as a 4-connected line of raised cells.
  for (const b of world.barriers) {
    const len = Math.hypot(b.x2 - b.x1, b.z2 - b.z1);
    const steps = Math.max(2, Math.ceil(len / (grid.dx / 3)));
    let prevI = -1;
    let prevJ = -1;
    for (let s = 0; s <= steps; s++) {
      const x = b.x1 + ((b.x2 - b.x1) * s) / steps;
      const z = b.z1 + ((b.z2 - b.z1) * s) / steps;
      const k = cellIndexAt(grid, x, z);
      const i = k % n;
      const j = Math.floor(k / n);
      const crest = b.baseY + b.height;
      const mark = (kk: number) => {
        bed[kk] = Math.max(bed[kk], crest);
        barrierMask[kk] = 1;
      };
      mark(k);
      if (prevI >= 0 && prevI !== i && prevJ !== j) mark(prevJ * n + i); // close diagonal gaps
      prevI = i;
      prevJ = j;
    }
  }
  // Close gaps between consecutive segments.
  for (let i = 0; i < n; i++) {
    let lastJ = -1;
    for (let j = 0; j < n; j++) if (barrierMask[j * n + i]) lastJ = j;
    if (lastJ < 0) continue;
    const ni = i + 1;
    if (ni >= n) continue;
    let nj = -1;
    for (let j = 0; j < n; j++) if (barrierMask[j * n + ni]) nj = j;
    if (nj < 0) continue;
    const lo = Math.min(lastJ, nj);
    const hi = Math.max(lastJ, nj);
    for (let j = lo; j <= hi; j++) {
      const k = j * n + i;
      if (!barrierMask[k]) {
        bed[k] = Math.max(bed[k], bed[lastJ * n + i]);
        barrierMask[k] = 1;
      }
    }
  }

  // Vegetation roughness.
  for (const t of world.trees) {
    const k = cellIndexAt(grid, t.x, t.z);
    manning[k] = Math.min(manning[k] + 0.012, 0.12);
  }

  const buildings: SimBuilding[] = world.buildings.map((b, idx) => {
    const cells: number[] = [];
    const i0 = Math.max(0, Math.floor((b.x - b.w / 2 + grid.size / 2) / grid.dx));
    const i1 = Math.min(n - 1, Math.floor((b.x + b.w / 2 + grid.size / 2) / grid.dx));
    const j0 = Math.max(0, Math.floor((b.z - b.d / 2 + grid.size / 2) / grid.dx));
    const j1 = Math.min(n - 1, Math.floor((b.z + b.d / 2 + grid.size / 2) / grid.dx));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const [cx, cz] = cellCenter(grid, i, j);
        if (Math.abs(cx - b.x) <= b.w / 2 && Math.abs(cz - b.z) <= b.d / 2) cells.push(j * n + i);
      }
    }
    const solid = cells.length > 0;
    if (!solid) cells.push(cellIndexAt(grid, b.x, b.z));
    const area = b.w * b.d;
    for (const k of cells) {
      if (solid) block[k] = 1;
      else block[k] = Math.min(0.9, block[k] + area / (grid.dx * grid.dx));
      cellBuilding[k] = idx;
    }
    const cellSet = new Set(cells);
    const samples = new Set<number>(solid ? [] : cells);
    for (const k of cells) {
      const ci = k % n;
      const cj = Math.floor(k / n);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = ci + di;
          const jj = cj + dj;
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
          const kk = jj * n + ii;
          if (!cellSet.has(kk)) samples.add(kk);
        }
      }
    }
    const config = world.config;
    return {
      id: b.id,
      typeIndex: BUILDING_TYPES.indexOf(b.type as BuildingType),
      materialIndex: MATERIALS.indexOf(b.material as MaterialType),
      capacity: buildingCapacity(b.material, b.type, b.h, config.buildingResistance, config.durability),
      height: b.h,
      area,
      x: b.x,
      z: b.z,
      cells: Int32Array.from(cells),
      samples: Int32Array.from(samples),
      solid,
    };
  });

  const trees: SimTree[] = world.trees.map((t) => ({
    id: t.id,
    cell: cellIndexAt(grid, t.x, t.z),
    x: t.x,
    z: t.z,
    height: t.height,
    capacity: treeCapacity(t.height, world.config.treeResistance),
  }));
  const vehicles: SimVehicle[] = world.vehicles.map((v) => ({ id: v.id, cell: cellIndexAt(grid, v.x, v.z), x: v.x, z: v.z, yaw: v.yaw }));

  return { grid, terrain, bed, manning, block, cellBuilding, shoreDist, land, zone, barrierMask, buildings, trees, vehicles, volcano: world.volcano };
}
