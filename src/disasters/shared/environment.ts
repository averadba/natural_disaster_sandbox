import { clamp } from '../../core/math';
import type { EnvironmentConfig } from '../../engine/environment/types';
import type { ParamDef } from '../types';

/** Environment and structure settings shared by every coastal disaster module. */
export const DEFAULT_ENVIRONMENT: EnvironmentConfig = {
  type: 'coastal-city',
  seed: 'terraforce-01',
  terrainElevation: 14,
  coastalSlope: 0.012,
  waterDepth: 40,
  surfaceType: 'urban',
  surfaceFriction: 1,
  vegetationDensity: 0.5,
  buildingDensity: 0.65,
  buildingHeight: 0.5,
  material: 'reinforced-concrete',
  buildingResistance: 1,
  durability: 1,
  treeResistance: 1,
  debrisDensity: 0.5,
  barriers: false,
  barrierHeight: 4,
  volcanoHeight: 0,
};

export const DEFAULT_VOLCANO_HEIGHT = 220;
export const VOLCANO_HEIGHT_RANGE = { min: 120, max: 320 };

export const ENVIRONMENT_PARAM_DEFS: ParamDef[] = [
  // Environment
  { key: 'seed', label: 'Random seed', group: 'environment', target: 'environment', kind: 'select', regenerates: true, help: 'The same seed reproduces the exact same environment.' },
  { key: 'terrainElevation', label: 'Terrain elevation (hills)', group: 'environment', target: 'environment', kind: 'number', min: 0, max: 40, step: 1, unit: 'm', regenerates: true, help: 'Amplitude of inland hills.' },
  { key: 'coastalSlope', label: 'Coastal slope', group: 'environment', target: 'environment', kind: 'number', min: 0.002, max: 0.06, step: 0.001, unit: 'm/m', regenerates: true, help: 'How quickly the ground rises inland. Flat coasts flood much farther.' },
  { key: 'waterDepth', label: 'Offshore water depth', group: 'environment', target: 'environment', kind: 'number', min: 12, max: 80, step: 1, unit: 'm', regenerates: true, help: 'Still-water depth at the offshore boundary; controls wave speed √(g·h).' },
  { key: 'surfaceType', label: 'Surface type', group: 'environment', target: 'environment', kind: 'select', regenerates: true, advanced: true, options: [ { value: 'urban', label: 'Urban (paved)' }, { value: 'grass', label: 'Grass' }, { value: 'soil', label: 'Bare soil' }, { value: 'sand', label: 'Sand' } ], help: 'Sets base Manning roughness (paved 0.016 … grass 0.035).' },
  { key: 'surfaceFriction', label: 'Surface friction', group: 'environment', target: 'environment', kind: 'number', min: 0.5, max: 2.5, step: 0.05, unit: '×', regenerates: true, advanced: true, help: 'Multiplier on Manning roughness.' },
  { key: 'vegetationDensity', label: 'Vegetation density', group: 'environment', target: 'environment', kind: 'number', min: 0, max: 1, step: 0.05, regenerates: true, help: 'Trees add flow resistance and can be uprooted.' },
  { key: 'buildingDensity', label: 'Building density', group: 'environment', target: 'environment', kind: 'number', min: 0, max: 1, step: 0.05, regenerates: true, help: 'Fraction of lots that contain buildings.' },
  { key: 'buildingHeight', label: 'Building height distribution', group: 'environment', target: 'environment', kind: 'number', min: 0, max: 1, step: 0.05, regenerates: true, advanced: true, help: 'Skews building heights taller.' },
  // Structure
  { key: 'material', label: 'Dominant construction material', group: 'structure', target: 'environment', kind: 'select', regenerates: true, options: [ { value: 'reinforced-concrete', label: 'Reinforced concrete' }, { value: 'steel', label: 'Steel frame' }, { value: 'masonry', label: 'Masonry' }, { value: 'wood', label: 'Wood frame' } ], help: 'Most buildings use this material where plausible for their type.' },
  { key: 'buildingResistance', label: 'Building resistance', group: 'structure', target: 'environment', kind: 'number', min: 0.3, max: 3, step: 0.05, unit: '×', illustrative: true, regenerates: true, help: 'Multiplier on structural capacity (design standard).' },
  { key: 'durability', label: 'Structural durability', group: 'structure', target: 'environment', kind: 'number', min: 0.3, max: 2, step: 0.05, unit: '×', illustrative: true, regenerates: true, advanced: true, help: 'Multiplier reflecting age and maintenance.' },
  { key: 'treeResistance', label: 'Tree resistance', group: 'structure', target: 'environment', kind: 'number', min: 0.3, max: 3, step: 0.05, unit: '×', illustrative: true, regenerates: true, advanced: true, help: 'Multiplier on the flow needed to uproot trees.' },
  { key: 'debrisDensity', label: 'Debris density', group: 'structure', target: 'environment', kind: 'number', min: 0, max: 1, step: 0.05, illustrative: true, advanced: true, help: 'How many fragments damaged structures shed.' },
  { key: 'barriers', label: 'Coastal barrier (seawall)', group: 'structure', target: 'environment', kind: 'boolean', regenerates: true, help: 'Adds a continuous seawall behind the beach.' },
  { key: 'barrierHeight', label: 'Seawall height', group: 'structure', target: 'environment', kind: 'number', min: 1, max: 14, step: 0.5, unit: 'm', regenerates: true, help: 'Crest height above local ground.' },
];

export function sanitizeEnvironment(env: EnvironmentConfig): EnvironmentConfig {
  const out = { ...env };
  for (const def of ENVIRONMENT_PARAM_DEFS) {
    if (def.kind !== 'number') continue;
    const key = def.key as keyof EnvironmentConfig;
    const raw = Number(out[key]);
    const fallback = DEFAULT_ENVIRONMENT[key] as number;
    (out as Record<string, unknown>)[key] = clamp(Number.isFinite(raw) ? raw : fallback, def.min ?? -Infinity, def.max ?? Infinity);
  }
  const cone = Number(out.volcanoHeight);
  out.volcanoHeight = cone > 0 ? clamp(cone, VOLCANO_HEIGHT_RANGE.min, VOLCANO_HEIGHT_RANGE.max) : 0;
  if (typeof out.seed !== 'string' || out.seed.trim() === '') out.seed = DEFAULT_ENVIRONMENT.seed;
  out.seed = out.seed.slice(0, 64);
  out.barriers = Boolean(out.barriers);
  return out;
}

/** Clamps numeric parameters to their declared ranges, replacing non-finite values with defaults. */
export function clampParams<P extends Record<string, number>>(p: P, defs: ParamDef[], defaults: P): P {
  const out: Record<string, number> = { ...p };
  for (const def of defs) {
    if (def.target !== 'params' || def.kind !== 'number') continue;
    const raw = Number(out[def.key]);
    out[def.key] = clamp(Number.isFinite(raw) ? raw : defaults[def.key], def.min ?? -Infinity, def.max ?? Infinity);
  }
  return out as P;
}
