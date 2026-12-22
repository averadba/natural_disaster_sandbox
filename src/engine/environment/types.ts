/**
 * Environment (scenario world) data model. A World is produced deterministically
 * from an EnvironmentConfig (including its seed) by a procedural generator.
 * Coordinates: x east (m), z south→north inland (m), y up (m, 0 = still-water level).
 * The ocean lies on the -z side of the simulation domain.
 */

export type EnvironmentType = 'coastal-city' | 'residential' | 'tropical-forest' | 'tropical-island' | 'industrial-port' | 'rural';
export type SurfaceType = 'sand' | 'grass' | 'urban' | 'soil';
export type MaterialType = 'wood' | 'masonry' | 'steel' | 'reinforced-concrete';
export type BuildingType = 'highrise' | 'commercial' | 'residential' | 'house' | 'industrial' | 'community';

export const MATERIALS: readonly MaterialType[] = ['wood', 'masonry', 'steel', 'reinforced-concrete'];
export const BUILDING_TYPES: readonly BuildingType[] = ['highrise', 'commercial', 'residential', 'house', 'industrial', 'community'];

export interface EnvironmentConfig {
  type: EnvironmentType;
  seed: string;
  /** Amplitude of inland hills (m). */
  terrainElevation: number;
  /** Inland ground rise per metre of distance from the shoreline (m/m). */
  coastalSlope: number;
  /** Still-water depth at the offshore boundary (m). */
  waterDepth: number;
  surfaceType: SurfaceType;
  /** Multiplier on Manning roughness (dimensionless). */
  surfaceFriction: number;
  /** 0..1 */
  vegetationDensity: number;
  /** 0..1 */
  buildingDensity: number;
  /** 0..1 — skews the building height distribution taller. */
  buildingHeight: number;
  /** Dominant construction material. */
  material: MaterialType;
  /** Multiplier on structural capacity (dimensionless). */
  buildingResistance: number;
  /** Multiplier on structural capacity reflecting age/maintenance (dimensionless). */
  durability: number;
  /** Multiplier on tree uprooting threshold (dimensionless). */
  treeResistance: number;
  /** 0..1 — how many fragments a damaged structure sheds. */
  debrisDensity: number;
  barriers: boolean;
  /** Seawall crest height above local ground (m). */
  barrierHeight: number;
  /** Summit height of the volcano inland (m above its base); 0 = no volcano. */
  volcanoHeight: number;
}

/** Cone placed inland of the town. */
export interface VolcanoShape {
  x: number;
  z: number;
  height: number;
  radius: number;
  craterRadius: number;
  /** Direction of the gap in the crater rim: angle from seaward (−z), positive towards +x (rad). */
  breachHeading: number;
}

export interface BuildingSpec {
  id: number;
  x: number;
  z: number;
  /** Footprint along x (m). */
  w: number;
  /** Footprint along z (m). */
  d: number;
  /** Height above base (m). */
  h: number;
  baseY: number;
  type: BuildingType;
  material: MaterialType;
  color: number;
}

export type TreeKind = 'broadleaf' | 'palm' | 'conifer';
export interface TreeSpec {
  id: number;
  x: number;
  z: number;
  baseY: number;
  height: number;
  kind: TreeKind;
}

export interface VehicleSpec {
  id: number;
  x: number;
  z: number;
  baseY: number;
  yaw: number;
  color: number;
  kind: 'car' | 'truck' | 'container' | 'boat';
}

export interface RoadSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  kind: 'street' | 'avenue' | 'coastal' | 'rural';
}

export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface BarrierSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height: number;
  thickness: number;
  baseY: number;
}

export interface PointProp {
  x: number;
  z: number;
  baseY: number;
}

export interface BridgeSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  deckY: number;
}

export interface FieldPatch extends Rect {
  color: string;
}

export interface TerrainModel {
  /** Ground elevation (m) at world position, excluding seawalls. */
  height(x: number, z: number): number;
  /** z-coordinate of the shoreline at a given x (m). */
  shoreline(x: number): number;
  /** Signed distance inland from the shoreline (m, negative offshore). */
  shoreDistance(x: number, z: number): number;
}

export interface World {
  config: EnvironmentConfig;
  /** Edge length of the square simulation domain (m), centred on the origin. */
  size: number;
  terrain: TerrainModel;
  buildings: BuildingSpec[];
  trees: TreeSpec[];
  vehicles: VehicleSpec[];
  roads: RoadSegment[];
  parks: Rect[];
  plazas: Rect[];
  fields: FieldPatch[];
  barriers: BarrierSegment[];
  streetlights: PointProp[];
  bridges: BridgeSpec[];
  /** Polyline of the canal centre, if any (for ground painting). */
  canal: { points: { x: number; z: number }[]; width: number } | null;
  volcano: VolcanoShape | null;
}
