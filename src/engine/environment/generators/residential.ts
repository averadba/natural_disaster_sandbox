import { Rng } from '../../../core/rng';
import { volcanoShape } from '../../terrain/volcano';
import { createTerrain } from '../../terrain/terrain';
import type { BuildingSpec, EnvironmentConfig, Rect, RoadSegment, TreeSpec, World } from '../types';
import { DOMAIN_SIZE, HALF, buildSeawall, coastalRoad, footprintOnLand, makeBuilding, makeTree, placeStreetlights, placeVehiclesAlongRoads } from './common';

const SHORE_Z = -320;

/** Low-rise residential neighbourhood: houses with driveways, residential streets, trees and community buildings. */
export function generateResidential(config: EnvironmentConfig): World {
  const rng = new Rng(`${config.seed}:residential`);
  const volcano = volcanoShape(config);
  const terrain = createTerrain({
    seed: config.seed,
    shoreZ: SHORE_Z,
    shoreWiggle: 60,
    waterDepth: config.waterDepth,
    coastalSlope: config.coastalSlope,
    hillAmplitude: config.terrainElevation,
    hillScale: 300,
    flatten: 0.4,
    flattenDistance: 500,
    beachWidth: 45,
    canal: null,
    volcano,
  });
  const roads: RoadSegment[] = [...coastalRoad(terrain, 60, 12)];
  const spacing = 76;
  const xs: number[] = [];
  for (let x = -HALF + 30; x <= HALF - 30; x += spacing * 2) xs.push(x);
  const zs: number[] = [];
  for (let z = SHORE_Z + 110; z <= HALF - 30; z += spacing) zs.push(z);
  for (const x of xs) roads.push({ x1: x, z1: terrain.shoreline(x) + 60, x2: x, z2: HALF - 30, width: 10, kind: 'street' });
  for (const z of zs) roads.push({ x1: -HALF, z1: z, x2: HALF, z2: z, width: 10, kind: 'street' });

  const buildings: BuildingSpec[] = [];
  const trees: TreeSpec[] = [];
  const parks: Rect[] = [];
  const plazas: Rect[] = [];
  let bid = 0;
  let tid = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < zs.length - 1; j++) {
      const x0 = xs[i] + 8;
      const x1 = xs[i + 1] - 8;
      const z0 = zs[j] + 8;
      const z1 = zs[j + 1] - 8;
      if (rng.chance(0.06 + 0.05 * config.vegetationDensity)) {
        parks.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 });
        const count = Math.round(((x1 - x0) * (z1 - z0)) / 180 * (0.3 + config.vegetationDensity));
        for (let k = 0; k < count; k++) trees.push(makeTree(tid++, terrain, rng.range(x0 + 3, x1 - 3), rng.range(z0 + 3, z1 - 3), 'broadleaf', rng));
        continue;
      }
      if (rng.chance(0.04)) {
        const cx = (x0 + x1) / 2;
        const cz = (z0 + z1) / 2;
        if (footprintOnLand(terrain, cx, cz, 40, 28)) buildings.push(makeBuilding(bid++, terrain, cx, cz, 40, 28, rng.range(8, 12), 'community', rng, config));
        plazas.push({ x: cx, z: cz, w: x1 - x0, d: z1 - z0 });
        continue;
      }
      const lotW = 20;
      for (let x = x0 + lotW / 2; x < x1 - lotW / 2 + 0.1; x += lotW) {
        for (const side of [0, 1]) {
          if (!rng.chance(0.4 + 0.58 * config.buildingDensity)) continue;
          const fw = rng.range(9, 13);
          const fd = rng.range(9, 12);
          const z = side === 0 ? z0 + fd / 2 + 6 : z1 - fd / 2 - 6;
          if (!footprintOnLand(terrain, x, z, fw, fd)) continue;
          buildings.push(makeBuilding(bid++, terrain, x, z, fw, fd, rng.range(4.5, 7.5 + 3 * config.buildingHeight), 'house', rng, config));
          // Driveway rectangle (painted on the ground).
          plazas.push({ x: x + fw / 2 - 2, z: side === 0 ? z0 + 3 : z1 - 3, w: 3.5, d: 6 });
          if (rng.chance(0.3 + 0.6 * config.vegetationDensity)) {
            const tz = side === 0 ? z + fd / 2 + 4 : z - fd / 2 - 4;
            trees.push(makeTree(tid++, terrain, x + rng.range(-6, 6), tz, rng.chance(0.15) ? 'palm' : 'broadleaf', rng));
          }
        }
      }
    }
  }
  for (let x = -HALF + 10; x < HALF - 10; x += 16) {
    if (!rng.chance(0.3 + 0.5 * config.vegetationDensity)) continue;
    const z = terrain.shoreline(x) + rng.range(30, 50);
    if (terrain.height(x, z) > 0.6) trees.push(makeTree(tid++, terrain, x, z, 'palm', rng));
  }
  const vehicles = placeVehiclesAlongRoads(roads, terrain, rng.fork('veh'), 0.5 + config.buildingDensity, 0, 600);
  const streetlights = placeStreetlights(roads, terrain, 40, 300);
  return {
    config,
    size: DOMAIN_SIZE,
    terrain,
    buildings,
    trees: trees.filter((t) => t.baseY > 0.2),
    vehicles,
    roads,
    parks,
    plazas,
    fields: [],
    barriers: config.barriers ? buildSeawall(terrain, 26, config.barrierHeight) : [],
    streetlights,
    bridges: [],
    canal: null,
    volcano,
  };
}
