import type { EnvironmentConfig } from '../engine/environment/types';
import type { SimWorld } from '../engine/environment/rasterize';
import type { SimMetrics, SeriesPoint } from '../engine/analytics/metrics';

export type DisasterId = 'tsunami' | 'tornado' | 'hurricane' | 'earthquake' | 'wildfire' | 'volcano' | 'flood' | 'landslide';

/** Describes one user-configurable parameter so UIs can be generated from data. */
export interface ParamDef {
  key: string;
  label: string;
  group: 'storm' | 'eruption' | 'flow' | 'wave' | 'environment' | 'structure' | 'simulation';
  /** Which config object the value lives in. */
  target: 'params' | 'environment';
  kind: 'number' | 'select' | 'boolean';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  /** True when the value is illustrative rather than scientifically calibrated. */
  illustrative?: boolean;
  /** Shown only in advanced mode. */
  advanced?: boolean;
  /** Changing this requires regenerating the environment. */
  regenerates?: boolean;
  help: string;
}

export interface Preset<P> {
  id: string;
  name: string;
  description: string;
  params: Partial<P>;
  environment?: Partial<EnvironmentConfig>;
}

export interface SimulationOptions {
  /** Maximum simultaneously simulated floating objects. */
  debrisLimit: number;
}

export type SimEvent =
  | { type: 'wave'; index: number; time: number }
  | { type: 'landfall'; time: number }
  /** Named stage of the disaster, e.g. the eyewall arriving. */
  | { type: 'phase'; label: string; tone: 'info' | 'warn' | 'danger'; time: number }
  | { type: 'collapse'; buildingId: number; time: number; x: number; z: number }
  | { type: 'completed'; time: number };

/** Labelled instant shown on the timeline. */
export interface TimelineMarker {
  time: number;
  label: string;
}

/** Weather over the domain at the snapshot time, used by weather visuals and audio. */
export interface WeatherState {
  /** Sustained wind components along x and z (m/s). */
  windX: number;
  windZ: number;
  gust: number;
  /** Rain intensity relative to a 60 mm/h downpour, 0..1. */
  rain: number;
  /** Mean sea level relative to still water (m). */
  seaLevel: number;
}

/** Eruption state used by the renderer. Grids share the simulation grid. */
export interface VolcanoState {
  /** Per cell: lava thickness (m) and temperature (1 = at the vent, 0 = just solid, below 0 = cooler rock). */
  lava: Float32Array;
  /** Per cell: depth (m) and velocity x, z (m/s); null when no pyroclastic flow is moving. */
  pyroclastic: Float32Array | null;
  /** Ash thickness (m); included only when metrics were refreshed. */
  ash: Float32Array | null;
  /** BOMB_STRIDE floats per airborne bomb. */
  bombs: Float32Array;
  /** 1 per burning building. */
  burning: Uint8Array;
  /** Real column height (km). */
  columnHeight: number;
  /** Explosive and effusive strength relative to their peaks, 0..1. */
  explosivity: number;
  effusion: number;
  /** Loss of daylight, 0..1. */
  darkness: number;
  /** Mean ash thickness over the town (m). */
  townAsh: number;
  windHeading: number;
  windSpeed: number;
}

/** Packed per-frame state transferred from the simulation (worker) to the renderer. */
export interface SimSnapshot {
  time: number;
  steps: number;
  n: number;
  /** n·n·4 floats: η (m), h (m), u (m/s), v (m/s). */
  field: Float32Array;
  /** Peak depth per cell; included only when metrics were refreshed. */
  maxDepth: Float32Array | null;
  /** Damage index per building (0..1). */
  buildingDamage: Float32Array;
  /** 0 standing, 1 affected, 2 uprooted and carried by the water, 3 blown down in place, 4 burned. */
  treeState: Uint8Array;
  /** 0 parked, 1 displaced. */
  vehicleState: Uint8Array;
  /** FLOATING_STRIDE floats per object. */
  floating: Float32Array;
  floatingCount: number;
  metrics: SimMetrics | null;
  /** Null for disasters without their own weather. */
  weather: WeatherState | null;
  /** Volcanic eruptions only. */
  volcano: VolcanoState | null;
  newSeries: SeriesPoint[];
  events: SimEvent[];
  /** Wall-clock ms spent stepping physics for this snapshot. */
  computeMs: number;
}

export interface DisasterSimulation {
  readonly time: number;
  /** Fixed internal time step (s). */
  readonly dt: number;
  readonly markers: TimelineMarker[];
  /** Advance by `seconds` of simulated time using fixed internal steps. */
  advance(seconds: number): void;
  /** Current metrics (computed on demand). */
  metrics(): SimMetrics;
  snapshot(): SimSnapshot;
  dispose(): void;
}

/** Every module's parameters are a flat set of numbers, so UI and persistence stay generic. */
export type ParamValues = Record<string, number>;

/**
 * Contract every disaster module implements. Modules plug into the same registry, worker,
 * UI, persistence and analytics (see `modules.ts`).
 */
export interface DisasterModule<P extends ParamValues = ParamValues> {
  id: DisasterId;
  name: string;
  tagline: string;
  available: boolean;
  defaultParams: P;
  paramDefs: ParamDef[];
  presets: Preset<P>[];
  defaultPresetId: string;
  /** Heading of the 'wave' parameter group. */
  waveGroupTitle: string;
  /** Short description of a parameter set, for saved scenarios and runs. */
  summarize(params: P): string;
  /** Clamps/repairs parameters so the simulation stays numerically stable. */
  sanitize(params: P, environment: EnvironmentConfig): P;
  createSimulation(world: SimWorld, params: P, environment: EnvironmentConfig, options: SimulationOptions): DisasterSimulation;
}

export interface DisasterInfo {
  id: DisasterId;
  name: string;
  available: boolean;
  phase: string;
}
