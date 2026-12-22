import { Rng } from '../../../core/rng';
import { volcanoShape } from '../../terrain/volcano';
import { createTerrain } from '../../terrain/terrain';
import type { BuildingSpec, EnvironmentConfig, FieldPatch, RoadSegment, TreeSpec, World } from '../types';
import { DOMAIN_SIZE, HALF, buildSeawall, coastalRoad, footprintOnLand, makeBuilding, makeTree, placeVehiclesAlongRoads } from './common';

const SHORE_Z = -330;
const FIELD_COLORS = ['#7a8f3a', '#9aa04a', '#b8a55a', '#6f8a34', '#8c7a46', '#a3b35a', '#c2a965'];

/** Rural coast: agricultural fields, barns, scattered farmhouses, rural roads and hedgerows. */
export function generateRural(config: EnvironmentConfig): World {
  const rng = new Rng(`${config.seed}:rural`);
  const volcano = volcanoShape(config);
  const terrain = createTerrain({
    seed: config.seed,
    shoreZ: SHORE_Z,
    shoreWiggle: 70,
    waterDepth: config.waterDepth,
    coastalSlope: config.coastalSlope,
    hillAmplitude: config.terrainElevation * 1.2,
    hillScale: 450,
    flatten: 0.2,
    flattenDistance: 400,
    beachWidth: 55,
    canal: null,
    volcano,
  });
  const roads: RoadSegment[] = [...coastalRoad(terrain, 70, 9)];
  const mainX = rng.range(-200, 200);
  roads.push({ x1: mainX, z1: terrain.shoreline(mainX) + 70, x2: mainX + rng.range(-120, 120), z2: HALF, width: 9, kind: 'rural' });
  const crossZ = [SHORE_Z + 380, SHORE_Z + 780];
  for (const z of crossZ) roads.push({ x1: -HALF, z1: z, x2: HALF, z2: z + rng.range(-40, 40), width: 8, kind: 'rural' });

  const fields: FieldPatch[] = [];
  const buildings: BuildingSpec[] = [];
  const trees: TreeSpec[] = [];
  let bid = 0;
  let tid = 0;
  const cell = 110;
  for (let x = -HALF + cell / 2; x < HALF; x += cell) {
    for (let z = SHORE_Z + 120 + cell / 2; z < HALF; z += cell) {
      const fx = x + rng.range(-10, 10);
      const fz = z + rng.range(-10, 10);
      if (terrain.height(fx, fz) < 0.8) continue;
      fields.push({ x: fx, z: fz, w: cell - rng.range(8, 18), d: cell - rng.range(8, 18), color: rng.pick(FIELD_COLORS) });
      // Hedgerow along one edge.
      if (rng.chance(0.3 + 0.6 * config.vegetationDensity)) {
        for (let s = -cell / 2; s < cell / 2; s += 9) {
          if (rng.chance(0.6)) trees.push(makeTree(tid++, terrain, fx + s, fz + cell / 2 - 3, rng.chance(0.3) ? 'conifer' : 'broadleaf', rng));
        }
      }
      if (rng.chance(0.12 + 0.2 * config.buildingDensity)) {
        const hx = fx + rng.range(-25, 25);
        const hz = fz + rng.range(-25, 25);
        if (footprintOnLand(terrain, hx, hz, 12, 10)) buildings.push(makeBuilding(bid++, terrain, hx, hz, 12, 10, rng.range(5, 7), 'house', rng, config));
        if (rng.chance(0.7) && footprintOnLand(terrain, hx + 24, hz, 18, 26)) {
          const barn = makeBuilding(bid++, terrain, hx + 24, hz, 18, 26, rng.range(7, 10), 'industrial', rng, config);
          barn.color = rng.pick([0x8b2e1f, 0x9c3b28, 0x7a4b2a, 0x8d8d86]);
          buildings.push(barn);
        }
      }
    }
  }
  for (let k = 0; k < 400 * config.vegetationDensity; k++) {
    const x = rng.range(-HALF + 10, HALF - 10);
    const z = rng.range(SHORE_Z, HALF - 10);
    if (terrain.height(x, z) > 0.8) trees.push(makeTree(tid++, terrain, x, z, rng.chance(0.3) ? 'conifer' : 'broadleaf', rng));
  }
  for (let x = -HALF + 10; x < HALF - 10; x += 18) {
    if (!rng.chance(0.2 + 0.4 * config.vegetationDensity)) continue;
    const z = terrain.shoreline(x) + rng.range(30, 60);
    if (terrain.height(x, z) > 0.6) trees.push(makeTree(tid++, terrain, x, z, 'palm', rng));
  }
  const vehicles = placeVehiclesAlongRoads(roads, terrain, rng.fork('veh'), 0.4, 0, 120);
  return {
    config,
    size: DOMAIN_SIZE,
    terrain,
    buildings,
    trees,
    vehicles,
    roads,
    parks: [],
    plazas: [],
    fields,
    barriers: config.barriers ? buildSeawall(terrain, 28, config.barrierHeight) : [],
    streetlights: [],
    bridges: [],
    canal: null,
    volcano,
  };
}
