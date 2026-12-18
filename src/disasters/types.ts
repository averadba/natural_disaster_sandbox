import type { EnvironmentConfig } from '../engine/environment/types';
import type { SimWorld } from '../engine/environment/rasterize';
import type { SimMetrics, SeriesPoint } from '../engine/analytics/metrics';

export type DisasterId = 'tsunami' | 'tornado' | 'hurricane' | 'earthquake' | 'wildfire' | 'volcano' | 'flood' | 'landslide';

/** Describes one user-configurable parameter so UIs can be generated from data. */
export interface ParamDef {
  key: string;
  label: string;
  group: 'wave' | 'environment' | 'structure' | 'simulation';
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
  | { type: 'collapse'; buildingId: number; time: number; x: number; z: number }
  | { type: 'completed'; time: number };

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
  /** 0 standing, 1 affected (wet), 2 uprooted. */
  treeState: Uint8Array;
  /** 0 parked, 1 displaced. */
  vehicleState: Uint8Array;
  /** FLOATING_STRIDE floats per object. */
  floating: Float32Array;
  floatingCount: number;
  metrics: SimMetrics | null;
  newSeries: SeriesPoint[];
  events: SimEvent[];
  /** Wall-clock ms spent stepping physics for this snapshot. */
  computeMs: number;
}

export interface DisasterSimulation {
  readonly time: number;
  /** Advance by `seconds` of simulated time using fixed internal steps. */
  advance(seconds: number): void;
  snapshot(): SimSnapshot;
  dispose(): void;
}

/**
 * Contract every disaster module implements. The tsunami module is the first implementation;
 * future modules (tornado, earthquake, ...) plug into the same registry, UI and analytics.
 */
export interface DisasterModule<P> {
  id: DisasterId;
  name: string;
  tagline: string;
  available: boolean;
  defaultParams: P;
  paramDefs: ParamDef[];
  presets: Preset<P>[];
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
