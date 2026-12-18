import type { Rng } from '../../../core/rng';
import type {
  BarrierSegment,
  BuildingSpec,
  BuildingType,
  EnvironmentConfig,
  MaterialType,
  PointProp,
  RoadSegment,
  TerrainModel,
  TreeKind,
  TreeSpec,
  VehicleSpec,
} from '../types';

/** Edge length of the square simulation domain (m). */
export const DOMAIN_SIZE = 1600;
export const HALF = DOMAIN_SIZE / 2;

const ALLOWED_MATERIALS: Record<BuildingType, MaterialType[]> = {
  highrise: ['reinforced-concrete', 'steel'],
  commercial: ['reinforced-concrete', 'steel', 'masonry'],
  residential: ['masonry', 'reinforced-concrete', 'wood'],
  house: ['wood', 'masonry'],
  industrial: ['steel', 'reinforced-concrete', 'masonry'],
  community: ['masonry', 'reinforced-concrete'],
};

/** Picks a construction material: the configured dominant material when plausible for the type. */
export function pickMaterial(rng: Rng, type: BuildingType, dominant: MaterialType): MaterialType {
  const allowed = ALLOWED_MATERIALS[type];
  if (allowed.includes(dominant) && rng.chance(0.7)) return dominant;
  if (rng.chance(0.25)) return dominant; // a minority still uses the dominant material regardless
  return rng.pick(allowed);
}

const PALETTES: Record<BuildingType, number[]> = {
  highrise: [0x9fb4c7, 0x7f93a8, 0xb9c6d2, 0x6d7f94, 0xa8b8c4, 0x8ea2b6],
  commercial: [0xc9c2b4, 0xb7aea0, 0xd7d0c3, 0xa99f91, 0xbfc7cc, 0xd0b89a],
  residential: [0xe0d3bf, 0xd6c2a6, 0xc7b39b, 0xe8dccb, 0xcfb8a0],
  house: [0xf0e6d6, 0xe3c9a8, 0xcfe0e8, 0xf2d4c2, 0xd9e4cf, 0xe8e0b8, 0xc9d6e3],
  industrial: [0x8c9196, 0x9aa3a8, 0x7d858c, 0xa7a08f, 0x6f7a83],
  community: [0xd8c7a6, 0xc9b28c, 0xe2d6bd],
};

export function pickColor(rng: Rng, type: BuildingType): number {
  return rng.pick(PALETTES[type]);
}

/** Places a building so its base sits at the lowest ground point under the footprint. */
export function makeBuilding(
  id: number,
  terrain: TerrainModel,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  type: BuildingType,
  rng: Rng,
  config: EnvironmentConfig,
): BuildingSpec {
  const hs = [
    terrain.height(x - w / 2, z - d / 2),
    terrain.height(x + w / 2, z - d / 2),
    terrain.height(x - w / 2, z + d / 2),
    terrain.height(x + w / 2, z + d / 2),
    terrain.height(x, z),
  ];
  const minY = Math.min(...hs);
  const maxY = Math.max(...hs);
  return {
    id,
    x,
    z,
    w,
    d,
    h: h + (maxY - minY),
    baseY: minY - 0.3,
    type,
    material: pickMaterial(rng, type, config.material),
    color: pickColor(rng, type),
  };
}

/** True when a footprint is fully on dry land with a margin (m) above still-water level. */
export function footprintOnLand(terrain: TerrainModel, x: number, z: number, w: number, d: number, margin = 0.6): boolean {
  return (
    terrain.height(x - w / 2, z - d / 2) > margin &&
    terrain.height(x + w / 2, z - d / 2) > margin &&
    terrain.height(x - w / 2, z + d / 2) > margin &&
    terrain.height(x + w / 2, z + d / 2) > margin
  );
}

export function inDomain(x: number, z: number, margin = 10): boolean {
  return Math.abs(x) < HALF - margin && Math.abs(z) < HALF - margin;
}

export function makeTree(id: number, terrain: TerrainModel, x: number, z: number, kind: TreeKind, rng: Rng): TreeSpec {
  const base = kind === 'palm' ? rng.range(8, 14) : kind === 'conifer' ? rng.range(9, 16) : rng.range(6, 13);
  return { id, x, z, baseY: terrain.height(x, z) - 0.2, height: base, kind };
}

const CAR_COLORS = [0xd9dde2, 0x1f2933, 0x9ca3af, 0xb91c1c, 0x1d4ed8, 0xf5f5f4, 0x334155, 0x0f766e, 0xca8a04, 0x6b7280];

/** Scatters vehicles along road segments (parked and in lanes). */
export function placeVehiclesAlongRoads(
  roads: RoadSegment[],
  terrain: TerrainModel,
  rng: Rng,
  density: number,
  startId: number,
  maxCount: number,
  avoid?: (x: number, z: number) => boolean,
): VehicleSpec[] {
  const out: VehicleSpec[] = [];
  let id = startId;
  for (const r of roads) {
    const len = Math.hypot(r.x2 - r.x1, r.z2 - r.z1);
    if (len < 1) continue;
    const dx = (r.x2 - r.x1) / len;
    const dz = (r.z2 - r.z1) / len;
    const nx = -dz;
    const nz = dx;
    const yaw = Math.atan2(dx, dz);
    for (let s = 8; s < len - 8; s += 11) {
      if (!rng.chance(0.16 * density)) continue;
      const lane = rng.pick([-1, 1]) * (r.width / 2 - (rng.chance(0.5) ? 2.2 : 4.8));
      const x = r.x1 + dx * s + nx * lane;
      const z = r.z1 + dz * s + nz * lane;
      if (!inDomain(x, z) || terrain.height(x, z) < 0.4) continue;
      if (avoid && avoid(x, z)) continue;
      out.push({
        id: id++,
        x,
        z,
        baseY: terrain.height(x, z),
        yaw: lane > 0 ? yaw : yaw + Math.PI,
        color: rng.pick(CAR_COLORS),
        kind: rng.chance(0.12) ? 'truck' : 'car',
      });
      if (out.length >= maxCount) return out;
    }
  }
  return out;
}

export function placeStreetlights(roads: RoadSegment[], terrain: TerrainModel, spacing: number, maxCount: number, avoid?: (x: number, z: number) => boolean): PointProp[] {
  const out: PointProp[] = [];
  for (const r of roads) {
    if (r.kind === 'street' || r.kind === 'rural') continue;
    const len = Math.hypot(r.x2 - r.x1, r.z2 - r.z1);
    const dx = (r.x2 - r.x1) / len;
    const dz = (r.z2 - r.z1) / len;
    for (let s = spacing / 2; s < len; s += spacing) {
      for (const side of [-1, 1]) {
        const x = r.x1 + dx * s - dz * side * (r.width / 2 + 1.2);
        const z = r.z1 + dz * s + dx * side * (r.width / 2 + 1.2);
        if (!inDomain(x, z) || terrain.height(x, z) < 0.3) continue;
        if (avoid && avoid(x, z)) continue;
        out.push({ x, z, baseY: terrain.height(x, z) });
        if (out.length >= maxCount) return out;
      }
    }
  }
  return out;
}

/** Builds a seawall that follows the shoreline at a fixed distance inland. */
export function buildSeawall(terrain: TerrainModel, offset: number, height: number, segment = 20): BarrierSegment[] {
  const out: BarrierSegment[] = [];
  for (let x = -HALF; x < HALF; x += segment) {
    const x2 = Math.min(HALF, x + segment);
    const z1 = terrain.shoreline(x) + offset;
    const z2 = terrain.shoreline(x2) + offset;
    const baseY = Math.min(terrain.height(x, z1), terrain.height(x2, z2));
    out.push({ x1: x, z1, x2, z2, height, thickness: 3, baseY: baseY - 0.5 });
  }
  return out;
}

/** Coastal road polyline segments following the shoreline. */
export function coastalRoad(terrain: TerrainModel, offset: number, width: number, step = 40): RoadSegment[] {
  const out: RoadSegment[] = [];
  for (let x = -HALF; x < HALF; x += step) {
    const x2 = Math.min(HALF, x + step);
    out.push({ x1: x, z1: terrain.shoreline(x) + offset, x2, z2: terrain.shoreline(x2) + offset, width, kind: 'coastal' });
  }
  return out;
}

/** Distance from point to segment (m). */
export function distToSegment(px: number, pz: number, r: { x1: number; z1: number; x2: number; z2: number }): number {
  const vx = r.x2 - r.x1;
  const vz = r.z2 - r.z1;
  const l2 = vx * vx + vz * vz;
  let t = l2 > 0 ? ((px - r.x1) * vx + (pz - r.z1) * vz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (r.x1 + t * vx), pz - (r.z1 + t * vz));
}
