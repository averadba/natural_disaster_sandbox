import { WET_THRESHOLD } from '../../core/units';
import { ZONES, type SimBuilding } from '../environment/rasterize';
import { BUILDING_TYPES, MATERIALS } from '../environment/types';
import { damageState, DamageState } from '../damage/damageModel';

/** Storm conditions and wind impact (hurricane module only). */
export interface StormMetrics {
  /** Sustained wind speed over the domain (m/s). */
  windSpeed: number;
  gust: number;
  peakGust: number;
  /** Onshore (+) / offshore (−) sustained wind component (m/s). */
  onshoreWind: number;
  /** Mean sea level relative to still water: surge + pressure + tide (m). */
  seaLevel: number;
  peakSeaLevel: number;
  /** Represented rain rate (mm/h) and storm total so far (mm). */
  rainRate: number;
  rainTotal: number;
  /** Distance from the coast to the storm centre (km). */
  eyeDistance: number;
  /** Buildings with at least minor damage attributable to wind. */
  buildingsWindDamaged: number;
}

/** Eruption state and impact by hazard (volcano module only). */
export interface VolcanoMetrics {
  /** Column height (km) and erupted magma flux (m³/s, dense-rock equivalent). */
  columnHeight: number;
  magmaFlux: number;
  /** Mean ash thickness over land beyond the cone (m). */
  townAsh: number;
  /** Area covered (m²), volume erupted (m³) and farthest distance from the summit (m). */
  lavaArea: number;
  lavaVolume: number;
  lavaReach: number;
  /** Area swept by pyroclastic flows (m²). */
  pdcArea: number;
  pdcPeakSpeed: number;
  pdcActive: boolean;
  laharActive: boolean;
  bombsLanded: number;
  bombHits: number;
  buildingsBurning: number;
  treesBurned: number;
  /** Buildings with at least minor damage attributable to each hazard. */
  damagedBy: { lava: number; ash: number; pyroclastic: number; bombs: number; fire: number };
  /** Leading edge of the active flow, for the following camera (m). */
  frontX: number;
  frontZ: number;
}

/** Aggregate impact statistics derived directly from simulation state. */
export interface SimMetrics {
  time: number;
  /** Flooded land area (m²): land cells with depth > WET_THRESHOLD. */
  floodedArea: number;
  /** Total land area considered (m²). */
  landArea: number;
  floodedPct: number;
  /** Maximum water depth over land (m). */
  maxDepth: number;
  /** Mean depth over flooded land cells (m). */
  avgDepth: number;
  /** Farthest inland distance of flooded land from the shoreline (m). */
  maxInland: number;
  /** Peak values reached so far during the run. */
  peakFloodedArea: number;
  peakMaxDepth: number;
  peakInland: number;
  /** Max/mean flow speed over flooded land (m/s). */
  maxVelocity: number;
  meanVelocity: number;
  /** Water volume over land (m³). */
  landVolume: number;
  buildingsTotal: number;
  buildingsAffected: number;
  buildingsDestroyed: number;
  buildingsUndamaged: number;
  /** Count of buildings in each damage state 0..5. */
  damageStates: number[];
  /** [typeIndex][state] counts. */
  damageByType: number[][];
  /** [materialIndex][state] counts. */
  damageByMaterial: number[][];
  vehiclesTotal: number;
  vehiclesDisplaced: number;
  treesTotal: number;
  treesAffected: number;
  treesUprooted: number;
  debrisGenerated: number;
  debrisActive: number;
  zones: { name: string; floodedPct: number; buildings: number; buildingsDamaged: number }[];
  /** Farthest z (m) of significantly raised water — used by the wave-following camera. */
  frontZ: number;
  /** Absent in runs saved before storms were supported. */
  storm?: StormMetrics | null;
  volcano?: VolcanoMetrics | null;
}

export interface SeriesPoint {
  t: number;
  /** hectares */
  floodedArea: number;
  maxDepth: number;
  buildingsAffected: number;
  buildingsDestroyed: number;
  maxVelocity: number;
  meanVelocity: number;
  inland: number;
  windSpeed?: number;
  gust?: number;
  seaLevel?: number;
  rainTotal?: number;
  columnHeight?: number;
  /** cm */
  townAsh?: number;
  /** hectares */
  lavaArea?: number;
  pdcArea?: number;
}

export interface MetricsInput {
  time: number;
  n: number;
  dx: number;
  bed: Float32Array;
  h: Float32Array;
  speed: Float32Array;
  land: Uint8Array;
  block: Float32Array;
  shoreDist: Float32Array;
  zone: Uint8Array;
  buildings: SimBuilding[];
  buildingDamage: Float32Array;
  buildingWet: Uint8Array;
  treeState: Uint8Array;
  vehicleState: Uint8Array;
  debrisGenerated: number;
  debrisActive: number;
  frontThreshold: number;
  previous?: Pick<SimMetrics, 'peakFloodedArea' | 'peakMaxDepth' | 'peakInland'> | null;
  /**
   * When set, inland reach only counts flooding connected to the sea with a surface below
   * this level (m), so rainwater ponds far inland are not reported as sea reach.
   */
  seaReachLevel?: number | null;
  storm?: StormMetrics | null;
  volcano?: VolcanoMetrics | null;
}

export function emptyStateCounts(): number[] {
  return [0, 0, 0, 0, 0, 0];
}

/** Marks wet cells connected to the sea whose water surface lies below `level`. */
function seaConnected(inp: MetricsInput, level: number): Uint8Array {
  const { n, h, bed, land } = inp;
  const seen = new Uint8Array(n * n);
  const stack: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!land[i] && h[i] > WET_THRESHOLD) {
      seen[i] = 1;
      stack.push(i);
    }
  }
  const visit = (k: number) => {
    if (seen[k] || h[k] <= WET_THRESHOLD || bed[k] + h[k] > level) return;
    seen[k] = 1;
    stack.push(k);
  };
  while (stack.length) {
    const k = stack.pop() as number;
    const i = k % n;
    if (i > 0) visit(k - 1);
    if (i < n - 1) visit(k + 1);
    if (k >= n) visit(k - n);
    if (k < n * (n - 1)) visit(k + n);
  }
  return seen;
}

export function computeMetrics(inp: MetricsInput): SimMetrics {
  const { n, dx, h, speed, land, block, shoreDist, zone } = inp;
  const cellArea = dx * dx;
  let landCells = 0;
  let wetCells = 0;
  let depthSum = 0;
  let maxDepth = 0;
  let maxInland = 0;
  let maxVel = 0;
  let velSum = 0;
  let volume = 0;
  let frontZ = -Infinity;
  const zoneLand = new Array(ZONES.length).fill(0);
  const zoneWet = new Array(ZONES.length).fill(0);
  const half = (n * dx) / 2;
  const sea = inp.seaReachLevel != null ? seaConnected(inp, inp.seaReachLevel) : null;
  for (let k = 0; k < n * n; k++) {
    const hk = h[k];
    // Wave front: wet land, or offshore water raised above the front threshold.
    if (hk > WET_THRESHOLD && (!sea || sea[k]) && (land[k] || inp.bed[k] + hk > inp.frontThreshold)) {
      const z = -half + (Math.floor(k / n) + 0.5) * dx;
      if (z > frontZ) frontZ = z;
    }
    if (!land[k] || block[k] >= 0.95) continue;
    landCells++;
    zoneLand[zone[k]]++;
    if (hk > WET_THRESHOLD) {
      wetCells++;
      zoneWet[zone[k]]++;
      depthSum += hk;
      volume += hk * cellArea;
      if (hk > maxDepth) maxDepth = hk;
      if (shoreDist[k] > maxInland && (!sea || sea[k])) maxInland = shoreDist[k];
      const s = speed[k];
      velSum += s;
      if (s > maxVel) maxVel = s;
    }
  }

  const damageStates = emptyStateCounts();
  const damageByType = BUILDING_TYPES.map(() => emptyStateCounts());
  const damageByMaterial = MATERIALS.map(() => emptyStateCounts());
  const zoneBuildings = new Array(ZONES.length).fill(0);
  const zoneDamaged = new Array(ZONES.length).fill(0);
  let affected = 0;
  for (let b = 0; b < inp.buildings.length; b++) {
    const bd = inp.buildings[b];
    const st = damageState(inp.buildingDamage[b]);
    damageStates[st]++;
    if (bd.typeIndex >= 0) damageByType[bd.typeIndex][st]++;
    if (bd.materialIndex >= 0) damageByMaterial[bd.materialIndex][st]++;
    if (st > DamageState.Undamaged || inp.buildingWet[b]) affected++;
    const zk = zone[bd.cells[0]];
    zoneBuildings[zk]++;
    if (st > DamageState.Undamaged) zoneDamaged[zk]++;
  }

  let treesAffected = 0;
  let treesUprooted = 0;
  for (let i = 0; i < inp.treeState.length; i++) {
    if (inp.treeState[i] >= 1) treesAffected++;
    if (inp.treeState[i] === 2 || inp.treeState[i] === 3) treesUprooted++;
  }
  let vehiclesDisplaced = 0;
  for (let i = 0; i < inp.vehicleState.length; i++) if (inp.vehicleState[i]) vehiclesDisplaced++;

  const floodedArea = wetCells * cellArea;
  const prev = inp.previous;
  return {
    time: inp.time,
    floodedArea,
    landArea: landCells * cellArea,
    floodedPct: landCells > 0 ? (100 * wetCells) / landCells : 0,
    maxDepth,
    avgDepth: wetCells > 0 ? depthSum / wetCells : 0,
    maxInland,
    peakFloodedArea: Math.max(prev?.peakFloodedArea ?? 0, floodedArea),
    peakMaxDepth: Math.max(prev?.peakMaxDepth ?? 0, maxDepth),
    peakInland: Math.max(prev?.peakInland ?? 0, maxInland),
    maxVelocity: maxVel,
    meanVelocity: wetCells > 0 ? velSum / wetCells : 0,
    landVolume: volume,
    buildingsTotal: inp.buildings.length,
    buildingsAffected: affected,
    buildingsDestroyed: damageStates[DamageState.Destroyed],
    buildingsUndamaged: damageStates[DamageState.Undamaged],
    damageStates,
    damageByType,
    damageByMaterial,
    vehiclesTotal: inp.vehicleState.length,
    vehiclesDisplaced,
    treesTotal: inp.treeState.length,
    treesAffected,
    treesUprooted,
    debrisGenerated: inp.debrisGenerated,
    debrisActive: inp.debrisActive,
    zones: ZONES.map((z, i) => ({
      name: z.name,
      floodedPct: zoneLand[i] > 0 ? (100 * zoneWet[i]) / zoneLand[i] : 0,
      buildings: zoneBuildings[i],
      buildingsDamaged: zoneDamaged[i],
    })),
    frontZ: Number.isFinite(frontZ) ? frontZ : -half,
    storm: inp.storm ?? null,
    volcano: inp.volcano ?? null,
  };
}

export function toSeriesPoint(m: SimMetrics): SeriesPoint {
  return {
    t: Math.round(m.time * 10) / 10,
    floodedArea: m.floodedArea / 10000,
    maxDepth: m.maxDepth,
    buildingsAffected: m.buildingsAffected,
    buildingsDestroyed: m.buildingsDestroyed,
    maxVelocity: m.maxVelocity,
    meanVelocity: m.meanVelocity,
    inland: m.maxInland,
    ...(m.storm ? { windSpeed: m.storm.windSpeed, gust: m.storm.gust, seaLevel: m.storm.seaLevel, rainTotal: m.storm.rainTotal } : {}),
    ...(m.volcano ? { columnHeight: m.volcano.columnHeight, townAsh: m.volcano.townAsh * 100, lavaArea: m.volcano.lavaArea / 10000, pdcArea: m.volcano.pdcArea / 10000 } : {}),
  };
}
