import { Rng } from '../../core/rng';
import { BUILDABLE_CONE_FRACTION, coneFraction } from '../terrain/volcano';
import { HALF, makeTree } from './generators/common';
import type { RoadSegment, VolcanoShape, World } from './types';

const TREE_LINE = 0.5; // cone fraction above which nothing grows

/** Keeps the parts of a road that lie outside the cone. */
function clipRoad(r: RoadSegment, v: VolcanoShape, radius: number): RoadSegment[] {
  const dx = r.x2 - r.x1;
  const dz = r.z2 - r.z1;
  const fx = r.x1 - v.x;
  const fz = r.z1 - v.z;
  const a = dx * dx + dz * dz;
  const b = 2 * (fx * dx + fz * dz);
  const disc = b * b - 4 * a * (fx * fx + fz * fz - radius * radius);
  if (a === 0 || disc <= 0) return [r];
  const t1 = (-b - Math.sqrt(disc)) / (2 * a);
  const t2 = (-b + Math.sqrt(disc)) / (2 * a);
  if (t2 <= 0 || t1 >= 1) return [r];
  const at = (t: number) => ({ x: r.x1 + dx * t, z: r.z1 + dz * t });
  const out: RoadSegment[] = [];
  if (t1 > 0) out.push({ ...r, x2: at(t1).x, z2: at(t1).z });
  if (t2 < 1) out.push({ ...r, x1: at(t2).x, z1: at(t2).z });
  return out;
}

/** Clears the volcano's flanks of construction and grows forest on the lower slopes. */
export function applyVolcano(world: World, v: VolcanoShape): World {
  const buildable = (p: { x: number; z: number }) => coneFraction(v, p.x, p.z) > BUILDABLE_CONE_FRACTION;
  const { config, terrain } = world;
  const trees = world.trees.filter(buildable);
  const rng = new Rng(`${config.seed}:volcano-forest`);
  let id = world.trees.reduce((m, t) => Math.max(m, t.id), -1) + 1;
  const attempts = Math.round(900 * config.vegetationDensity);
  for (let i = 0; i < attempts; i++) {
    const s = rng.range(TREE_LINE, 1);
    const a = rng.range(0, Math.PI * 2);
    const x = v.x + Math.cos(a) * s * v.radius;
    const z = v.z + Math.sin(a) * s * v.radius;
    // Forest thins out towards the tree line.
    if (rng.next() > (s - TREE_LINE) / 0.3 || s > BUILDABLE_CONE_FRACTION) continue;
    if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8 || terrain.height(x, z) < 1) continue;
    trees.push(makeTree(id++, terrain, x, z, rng.chance(0.55) ? 'conifer' : 'broadleaf', rng));
  }
  return {
    ...world,
    trees,
    buildings: world.buildings.filter(buildable),
    vehicles: world.vehicles.filter(buildable),
    streetlights: world.streetlights.filter(buildable),
    parks: world.parks.filter(buildable),
    plazas: world.plazas.filter(buildable),
    fields: world.fields.filter(buildable),
    roads: world.roads.flatMap((r) => clipRoad(r, v, BUILDABLE_CONE_FRACTION * v.radius)),
  };
}
