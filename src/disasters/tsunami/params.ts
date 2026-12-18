import { clamp } from '../../core/math';
import type { EnvironmentConfig } from '../../engine/environment/types';
import type { ParamDef, Preset } from '../types';

export interface TsunamiParams {
  /** Crest amplitude of the first wave at the offshore boundary (m). */
  waveHeight: number;
  /** Amplitude of each subsequent wave relative to the first (ratio). */
  subsequentAmplitude: number;
  /** Characteristic wavelength of each pulse (m). */
  wavelength: number;
  /** Approach angle relative to the shore normal (degrees, + from the west). */
  direction: number;
  /** Multiplier on gravitational wave celerity √(g·h) (illustrative). */
  speedFactor: number;
  waveCount: number;
  /** Time between successive wave crests (s). */
  waveInterval: number;
  /** Distance from the wave source to the domain boundary (m) — delays arrival. */
  offshoreDistance: number;
  /** Leading trough depth relative to crest (0 = none) — produces the classic shoreline drawback. */
  drawback: number;
  /** 0..1 — boundary noise and surface chop. */
  turbulence: number;
  /** Total simulated duration (s). */
  duration: number;
}

export const DEFAULT_TSUNAMI_PARAMS: TsunamiParams = {
  waveHeight: 6,
  subsequentAmplitude: 0.75,
  wavelength: 900,
  direction: 0,
  speedFactor: 1,
  waveCount: 3,
  waveInterval: 110,
  offshoreDistance: 300,
  drawback: 0.35,
  turbulence: 0.3,
  duration: 480,
};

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
};

export const TSUNAMI_PARAM_DEFS: ParamDef[] = [
  // Wave
  { key: 'waveHeight', label: 'Initial wave height', group: 'wave', target: 'params', kind: 'number', min: 0, max: 24, step: 0.5, unit: 'm', help: 'Crest amplitude of the first wave where it enters the domain (offshore boundary). Waves grow as they shoal over shallower water. Capped at 60% of offshore depth for numerical stability.' },
  { key: 'waveCount', label: 'Number of waves', group: 'wave', target: 'params', kind: 'number', min: 1, max: 6, step: 1, help: 'Real tsunamis arrive as a train of waves; later waves can be larger.' },
  { key: 'waveInterval', label: 'Time between waves', group: 'wave', target: 'params', kind: 'number', min: 40, max: 300, step: 5, unit: 's', illustrative: true, help: 'Seconds between successive crests. Real tsunami periods are typically 5–60 minutes; times are compressed so the scenario plays out in minutes.' },
  { key: 'subsequentAmplitude', label: 'Subsequent wave amplitude', group: 'wave', target: 'params', kind: 'number', min: 0.2, max: 1.5, step: 0.05, unit: '× first', help: 'Amplitude of waves 2..N relative to the first.' },
  { key: 'wavelength', label: 'Wavelength', group: 'wave', target: 'params', kind: 'number', min: 250, max: 2500, step: 50, unit: 'm', illustrative: true, advanced: true, help: 'Pulse length. Real tsunami wavelengths are tens to hundreds of km — far larger than this 1.6 km domain — so this is scaled down for visual clarity.' },
  { key: 'direction', label: 'Wave direction', group: 'wave', target: 'params', kind: 'number', min: -45, max: 45, step: 1, unit: '°', help: 'Approach angle relative to the shore normal (0° = head-on).' },
  { key: 'speedFactor', label: 'Propagation speed factor', group: 'wave', target: 'params', kind: 'number', min: 0.6, max: 1.5, step: 0.05, unit: '×', illustrative: true, advanced: true, help: 'Scales effective gravity so waves travel faster/slower than √(g·h). 1.0 = physical.' },
  { key: 'offshoreDistance', label: 'Initial offshore distance', group: 'wave', target: 'params', kind: 'number', min: 0, max: 5000, step: 100, unit: 'm', advanced: true, help: 'Distance from the wave origin to the domain edge; delays the first arrival.' },
  { key: 'drawback', label: 'Leading trough (drawback)', group: 'wave', target: 'params', kind: 'number', min: 0, max: 0.6, step: 0.05, unit: '× crest', advanced: true, help: 'A leading depression makes the sea recede before the crest arrives — a classic natural warning sign.' },
  { key: 'turbulence', label: 'Water turbulence', group: 'wave', target: 'params', kind: 'number', min: 0, max: 1, step: 0.05, illustrative: true, help: 'Adds irregularity to the incoming waves and surface chop.' },
  { key: 'duration', label: 'Simulation duration', group: 'simulation', target: 'params', kind: 'number', min: 120, max: 1200, step: 30, unit: 's', help: 'Simulated time before the run completes automatically.' },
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

export const TSUNAMI_PRESETS: Preset<TsunamiParams>[] = [
  { id: 'moderate', name: 'Moderate tsunami', description: '3 m waves — floods the shorefront, limited structural damage.', params: { waveHeight: 3, waveCount: 2, subsequentAmplitude: 0.8, wavelength: 700, drawback: 0.3, turbulence: 0.2 } },
  { id: 'major', name: 'Major tsunami', description: '6 m wave train with drawback — significant inland flooding.', params: { waveHeight: 6, waveCount: 3, subsequentAmplitude: 0.75, wavelength: 900, drawback: 0.35, turbulence: 0.3 } },
  { id: 'extreme', name: 'Extreme event', description: '14 m waves — catastrophic inundation (cinematic).', params: { waveHeight: 14, waveCount: 3, subsequentAmplitude: 0.9, wavelength: 1300, drawback: 0.45, turbulence: 0.5 } },
  { id: 'protected', name: 'Protected coast', description: 'Major tsunami against an 8 m seawall.', params: { waveHeight: 6, waveCount: 3, wavelength: 900 }, environment: { barriers: true, barrierHeight: 8 } },
  { id: 'oblique', name: 'Oblique approach', description: 'Waves arriving at 30° along the coast.', params: { waveHeight: 7, waveCount: 2, direction: 30, wavelength: 1000 } },
  { id: 'calm', name: 'Calm sea (test)', description: 'Zero-amplitude waves — verifies a stable, dry coast.', params: { waveHeight: 0, waveCount: 1, turbulence: 0, drawback: 0 } },
];

/** Clamps parameters to their declared ranges and enforces stability constraints. */
export function sanitizeTsunamiParams(p: TsunamiParams, env: EnvironmentConfig): TsunamiParams {
  const out = { ...p };
  for (const def of TSUNAMI_PARAM_DEFS) {
    if (def.target !== 'params' || def.kind !== 'number') continue;
    const key = def.key as keyof TsunamiParams;
    const raw = Number(out[key]);
    const v = Number.isFinite(raw) ? raw : DEFAULT_TSUNAMI_PARAMS[key];
    out[key] = clamp(v, def.min ?? -Infinity, def.max ?? Infinity);
  }
  out.waveCount = Math.round(out.waveCount);
  // Waves taller than ~60% of offshore depth are strongly nonlinear (would break offshore)
  // and push the local-inertial solver outside its comfortable range.
  out.waveHeight = Math.min(out.waveHeight, 0.6 * env.waterDepth);
  return out;
}

export function sanitizeEnvironment(env: EnvironmentConfig): EnvironmentConfig {
  const out = { ...env };
  for (const def of TSUNAMI_PARAM_DEFS) {
    if (def.target !== 'environment' || def.kind !== 'number') continue;
    const key = def.key as keyof EnvironmentConfig;
    const raw = Number(out[key]);
    const fallback = DEFAULT_ENVIRONMENT[key] as number;
    (out as Record<string, unknown>)[key] = clamp(Number.isFinite(raw) ? raw : fallback, def.min ?? -Infinity, def.max ?? Infinity);
  }
  if (typeof out.seed !== 'string' || out.seed.trim() === '') out.seed = DEFAULT_ENVIRONMENT.seed;
  out.seed = out.seed.slice(0, 64);
  out.barriers = Boolean(out.barriers);
  return out;
}
