import { Rng } from '../../../core/rng';
import { volcanoShape } from '../../terrain/volcano';
import { createTerrain, canalCentreX, type CanalSpec } from '../../terrain/terrain';
import type { BridgeSpec, BuildingSpec, BuildingType, EnvironmentConfig, Rect, RoadSegment, TreeSpec, World } from '../types';
import {
  DOMAIN_SIZE,
  HALF,
  buildSeawall,
  coastalRoad,
  footprintOnLand,
  inDomain,
  makeBuilding,
  makeTree,
  placeStreetlights,
  placeVehiclesAlongRoads,
} from './common';

const SHORE_Z = -300;
const BLOCK = 96;

/**
 * Urban coastal city: downtown high-rises, a commercial ring, residential outskirts,
 * a street grid with avenues, a coastal road, beach, optional seawall, a canal with bridges,
 * parks, vehicles and streetlights.
 */
export function generateCoastalCity(config: EnvironmentConfig): World {
  const rng = new Rng(`${config.seed}:city`);
  const canal: CanalSpec = { x0: Math.round(rng.range(-320, 320)), width: 26, bedElevation: -2.6, length: config.volcanoHeight > 0 ? 260 : 620, meander: 35 };
  const volcano = volcanoShape(config);
  const terrain = createTerrain({
    seed: config.seed,
    shoreZ: SHORE_Z,
    shoreWiggle: 45,
    waterDepth: config.waterDepth,
    coastalSlope: config.coastalSlope,
    hillAmplitude: config.terrainElevation,
    hillScale: 380,
    flatten: 0.6,
    flattenDistance: 700,
    beachWidth: 40,
    canal,
    volcano,
  });

  const nearCanal = (x: number, z: number, margin: number): boolean => {
    const d = terrain.shoreDistance(x, z);
    if (d > canal.length + margin || d < -40) return false;
    return Math.abs(x - canalCentreX(canal, z)) < canal.width / 2 + margin;
  };

  const roads: RoadSegment[] = [];
  const coastOffset = 62;
  roads.push(...coastalRoad(terrain, coastOffset, 14));

  const zStart = SHORE_Z + 120;
  const zEnd = HALF - 40;
  const xLines: number[] = [];
  for (let x = -HALF + 32; x <= HALF - 32; x += BLOCK) xLines.push(x);
  const zLines: number[] = [];
  for (let z = zStart; z <= zEnd; z += BLOCK) zLines.push(z);

  const isAvenue = (k: number) => k % 3 === 1;
  xLines.forEach((x, k) => {
    const w = isAvenue(k) ? 20 : 12;
    roads.push({ x1: x, z1: terrain.shoreline(x) + coastOffset, x2: x, z2: zEnd, width: w, kind: isAvenue(k) ? 'avenue' : 'street' });
  });
  zLines.forEach((z, k) => {
    const w = isAvenue(k) ? 20 : 12;
    roads.push({ x1: -HALF, z1: z, x2: HALF, z2: z, width: w, kind: isAvenue(k) ? 'avenue' : 'street' });
  });

  const bridges: BridgeSpec[] = [];
  for (const z of zLines) {
    const d = terrain.shoreDistance(canalCentreX(canal, z), z);
    if (d > 0 && d < canal.length - 20) bridges.push({ x: canalCentreX(canal, z), z, w: canal.width + 16, d: 14, deckY: Math.max(2.2, terrain.height(canalCentreX(canal, z) + canal.width, z)) + 0.4 });
  }
  {
    const z = terrain.shoreline(canal.x0) + coastOffset;
    bridges.push({ x: canalCentreX(canal, z), z, w: canal.width + 16, d: 16, deckY: Math.max(2.2, terrain.height(canal.x0 + canal.width, z)) + 0.4 });
  }

  const centre = { x: rng.range(-220, 220), z: zStart + (volcano ? 110 : 280) };
  const buildings: BuildingSpec[] = [];
  const trees: TreeSpec[] = [];
  const parks: Rect[] = [];
  const plazas: Rect[] = [];
  let bid = 0;
  let tid = 0;
  const hScale = config.buildingHeight;

  const addPark = (rect: Rect) => {
    parks.push(rect);
    const count = Math.round(((rect.w * rect.d) / 160) * (0.25 + config.vegetationDensity));
    for (let i = 0; i < count; i++) {
      const x = rect.x + rng.range(-rect.w / 2 + 3, rect.w / 2 - 3);
      const z = rect.z + rng.range(-rect.d / 2 + 3, rect.d / 2 - 3);
      if (terrain.height(x, z) < 0.4 || nearCanal(x, z, 4)) continue;
      trees.push(makeTree(tid++, terrain, x, z, rng.chance(0.25) ? 'palm' : 'broadleaf', rng));
    }
  };

  const roadHalf = (k: number) => (isAvenue(k) ? 10 : 6);

  for (let xi = 0; xi < xLines.length - 1; xi++) {
    for (let zi = 0; zi < zLines.length - 1; zi++) {
      const bx0 = xLines[xi] + roadHalf(xi) + 3;
      const bx1 = xLines[xi + 1] - roadHalf(xi + 1) - 3;
      const bz0 = zLines[zi] + roadHalf(zi) + 3;
      const bz1 = zLines[zi + 1] - roadHalf(zi + 1) - 3;
      const cx = (bx0 + bx1) / 2;
      const cz = (bz0 + bz1) / 2;
      const bw = bx1 - bx0;
      const bd = bz1 - bz0;
      if (nearCanal(bx0, cz, 14) || nearCanal(bx1, cz, 14) || nearCanal(cx, cz, bw / 2 + 14)) {
        addPark({ x: cx, z: cz, w: bw, d: bd });
        continue;
      }
      const r = Math.hypot(cx - centre.x, (cz - centre.z) * 1.1);
      if (rng.chance(0.07 + 0.06 * config.vegetationDensity)) {
        addPark({ x: cx, z: cz, w: bw, d: bd });
        continue;
      }
      let cls: 'downtown' | 'commercial' | 'residential';
      if (r < 230) cls = 'downtown';
      else if (r < 480) cls = 'commercial';
      else cls = 'residential';

      const lots = cls === 'downtown' ? 2 : cls === 'commercial' ? (rng.chance(0.5) ? 2 : 3) : 4;
      if (cls !== 'residential') plazas.push({ x: cx, z: cz, w: bw, d: bd });
      const lw = bw / lots;
      const ld = bd / lots;
      for (let a = 0; a < lots; a++) {
        for (let b = 0; b < lots; b++) {
          if (!rng.chance(0.35 + 0.6 * config.buildingDensity)) continue;
          const lx = bx0 + lw * (a + 0.5);
          const lz = bz0 + ld * (b + 0.5);
          let type: BuildingType;
          let h: number;
          let fw: number;
          let fd: number;
          if (cls === 'downtown') {
            type = rng.chance(0.75 - r / 600) ? 'highrise' : 'commercial';
            const t = rng.next();
            h = type === 'highrise' ? 35 + (60 + 140 * hScale) * t * t * (1 - r / 400) + 20 * hScale : 14 + 26 * hScale * rng.next();
            fw = lw * rng.range(0.62, 0.82);
            fd = ld * rng.range(0.62, 0.82);
          } else if (cls === 'commercial') {
            type = rng.chance(0.55) ? 'commercial' : rng.chance(0.15) ? 'community' : 'residential';
            h = 9 + (12 + 34 * hScale) * rng.next();
            fw = lw * rng.range(0.6, 0.85);
            fd = ld * rng.range(0.6, 0.85);
          } else {
            type = rng.chance(0.82) ? 'house' : rng.chance(0.5) ? 'residential' : 'community';
            h = type === 'house' ? rng.range(5, 8) : 9 + 10 * hScale * rng.next();
            fw = Math.min(lw * 0.7, type === 'house' ? rng.range(9, 13) : lw * 0.8);
            fd = Math.min(ld * 0.7, type === 'house' ? rng.range(9, 14) : ld * 0.8);
          }
          if (!footprintOnLand(terrain, lx, lz, fw, fd)) continue;
          buildings.push(makeBuilding(bid++, terrain, lx, lz, fw, fd, h, type, rng, config));
          if (type === 'house' && rng.chance(0.55 * config.vegetationDensity + 0.15)) {
            const tx = lx + rng.range(-lw / 2 + 2, lw / 2 - 2);
            const tz = lz + (rng.chance(0.5) ? 1 : -1) * (fd / 2 + 2.5);
            if (terrain.height(tx, tz) > 0.5) trees.push(makeTree(tid++, terrain, tx, tz, 'broadleaf', rng));
          }
        }
      }
    }
  }

  // Waterfront strip between the coastal road and the first street: hotels and promenade parks.
  for (let xi = 0; xi < xLines.length - 1; xi++) {
    const x0 = xLines[xi] + roadHalf(xi) + 4;
    const x1 = xLines[xi + 1] - roadHalf(xi + 1) - 4;
    const cx = (x0 + x1) / 2;
    const zFront = terrain.shoreline(cx) + coastOffset + 12;
    const zBack = zStart - 10;
    if (zBack - zFront < 20) continue;
    const cz = (zFront + zBack) / 2;
    if (nearCanal(cx, cz, (x1 - x0) / 2 + 10) || rng.chance(0.35)) {
      addPark({ x: cx, z: cz, w: x1 - x0, d: zBack - zFront });
      continue;
    }
    const n = rng.int(1, 2);
    for (let i = 0; i < n; i++) {
      const fw = (x1 - x0) / n - 10;
      const fd = Math.min(30, zBack - zFront - 6);
      const bx = x0 + ((x1 - x0) / n) * (i + 0.5);
      if (!footprintOnLand(terrain, bx, cz, fw, fd)) continue;
      const type: BuildingType = rng.chance(0.6) ? 'commercial' : 'residential';
      buildings.push(makeBuilding(bid++, terrain, bx, cz, fw, fd, 10 + 30 * hScale * rng.next(), type, rng, config));
    }
  }

  // Beach palms between the shoreline and the coastal road.
  for (let x = -HALF + 10; x < HALF - 10; x += 14) {
    if (!rng.chance(0.25 + 0.6 * config.vegetationDensity)) continue;
    const z = terrain.shoreline(x) + rng.range(30, coastOffset - 10);
    if (terrain.height(x, z) < 0.6 || nearCanal(x, z, 6)) continue;
    trees.push(makeTree(tid++, terrain, x + rng.range(-4, 4), z, 'palm', rng));
  }

  // Street trees along avenues.
  for (const r of roads) {
    if (r.kind !== 'avenue') continue;
    const len = Math.hypot(r.x2 - r.x1, r.z2 - r.z1);
    const dx = (r.x2 - r.x1) / len;
    const dz = (r.z2 - r.z1) / len;
    for (let s = 10; s < len; s += 18) {
      if (!rng.chance(0.2 + 0.6 * config.vegetationDensity)) continue;
      const side = rng.chance(0.5) ? 1 : -1;
      const x = r.x1 + dx * s - dz * side * (r.width / 2 + 2.5);
      const z = r.z1 + dz * s + dx * side * (r.width / 2 + 2.5);
      if (!inDomain(x, z) || terrain.height(x, z) < 0.5 || nearCanal(x, z, 3)) continue;
      trees.push(makeTree(tid++, terrain, x, z, 'broadleaf', rng));
    }
  }

  const onBridge = (x: number, z: number) => bridges.some((b) => Math.abs(x - b.x) < b.w / 2 + 2 && Math.abs(z - b.z) < b.d / 2 + 2);
  const vehicles = placeVehiclesAlongRoads(roads, terrain, rng.fork('vehicles'), 0.4 + config.buildingDensity, 0, 900, (x, z) => nearCanal(x, z, 2) || onBridge(x, z));
  const streetlights = placeStreetlights(roads, terrain, 38, 700, (x, z) => nearCanal(x, z, 1));
  const barriers = config.barriers ? buildSeawall(terrain, 24, config.barrierHeight) : [];

  const canalPoints: { x: number; z: number }[] = [];
  for (let d = -40; d <= canal.length; d += 10) {
    // approximate canal centreline in world coordinates by iterating along z
    const z = SHORE_Z + d;
    canalPoints.push({ x: canalCentreX(canal, z), z });
  }

  return {
    config,
    size: DOMAIN_SIZE,
    terrain,
    buildings,
    trees,
    vehicles,
    roads,
    parks,
    plazas,
    fields: [],
    barriers,
    streetlights,
    bridges,
    canal: { points: canalPoints, width: canal.width },
    volcano,
  };
}
