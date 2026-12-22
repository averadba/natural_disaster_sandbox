import type { EnvironmentConfig } from '../engine/environment/types';
import { DEFAULT_ENVIRONMENT } from '../disasters/shared/environment';
import { environmentFor, getDisasterModule, isActiveDisaster, type ActiveDisasterId } from '../disasters/modules';
import type { ParamValues } from '../disasters/types';
import type { SimMetrics, SeriesPoint } from '../engine/analytics/metrics';
import { ENVIRONMENTS } from '../engine/environment/generate';
import { loadJSON, saveJSON, STORAGE_KEYS } from './storage';

/** Bump when the scenario JSON format changes incompatibly. */
export const SCENARIO_SCHEMA_VERSION = 1;
/** Bump when simulation behaviour changes so saved runs can be flagged as produced by an older model. */
export const SIMULATION_VERSION = '0.4.0';

export interface Scenario {
  schemaVersion: number;
  simulationVersion: string;
  id: string;
  name: string;
  disaster: ActiveDisasterId;
  createdAt: string;
  environment: EnvironmentConfig;
  params: ParamValues;
  /** Water grid resolution used (affects results). */
  waterGrid: number;
}

/** A completed (or stopped) run with its results, for comparison. */
export interface SavedRun {
  id: string;
  name: string;
  savedAt: string;
  scenario: Scenario;
  summary: SimMetrics;
  series: SeriesPoint[];
}

export interface ValidationResult<T> {
  ok: boolean;
  value?: T;
  errors: string[];
}

const ENV_TYPES = ENVIRONMENTS.map((e) => e.type);
const SURFACES = ['sand', 'grass', 'urban', 'soil'];
const MATERIALS = ['wood', 'masonry', 'steel', 'reinforced-concrete'];

export function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createScenario(name: string, disaster: ActiveDisasterId, environment: EnvironmentConfig, params: ParamValues, waterGrid: number): Scenario {
  return {
    schemaVersion: SCENARIO_SCHEMA_VERSION,
    simulationVersion: SIMULATION_VERSION,
    id: makeId(),
    name: name.trim().slice(0, 80) || 'Untitled scenario',
    disaster,
    createdAt: new Date().toISOString(),
    environment,
    params,
    waterGrid,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validates untrusted scenario JSON (e.g. an imported file). Unknown keys are dropped,
 * numeric values are range-checked and clamped, enumerations are verified.
 */
export function validateScenario(input: unknown): ValidationResult<Scenario> {
  const errors: string[] = [];
  if (!isObj(input)) return { ok: false, errors: ['Scenario must be a JSON object.'] };
  if (input.schemaVersion !== SCENARIO_SCHEMA_VERSION) errors.push(`Unsupported schemaVersion ${String(input.schemaVersion)} (expected ${SCENARIO_SCHEMA_VERSION}).`);
  const disaster = isActiveDisaster(input.disaster) ? input.disaster : null;
  if (!disaster) errors.push(`Unsupported disaster "${String(input.disaster)}".`);
  const env = input.environment;
  const params = input.params;
  if (!isObj(env)) errors.push('Missing "environment" object.');
  if (!isObj(params)) errors.push('Missing "params" object.');
  if (!disaster || errors.length) return { ok: false, errors };
  const mod = getDisasterModule(disaster);
  const e = env as Record<string, unknown>;
  const p = params as Record<string, unknown>;
  if (typeof e.type !== 'string' || !ENV_TYPES.includes(e.type as EnvironmentConfig['type'])) errors.push(`Unknown environment type "${String(e.type)}".`);
  if (e.surfaceType !== undefined && !SURFACES.includes(String(e.surfaceType))) errors.push(`Unknown surface type "${String(e.surfaceType)}".`);
  if (e.material !== undefined && !MATERIALS.includes(String(e.material))) errors.push(`Unknown material "${String(e.material)}".`);
  if (e.seed !== undefined && typeof e.seed !== 'string') errors.push('Environment seed must be a string.');
  for (const def of mod.paramDefs) {
    if (def.kind !== 'number') continue;
    const src = def.target === 'params' ? p : e;
    const v = src[def.key];
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`"${def.key}" must be a finite number.`);
  }
  if (errors.length) return { ok: false, errors };

  const environment: EnvironmentConfig = environmentFor(disaster, {
    ...DEFAULT_ENVIRONMENT,
    ...pick(e, Object.keys(DEFAULT_ENVIRONMENT)),
  } as EnvironmentConfig);
  const values = mod.sanitize({ ...mod.defaultParams, ...pick(p, Object.keys(mod.defaultParams)) } as ParamValues, environment);
  const grid = typeof input.waterGrid === 'number' && Number.isFinite(input.waterGrid) ? Math.round(Math.min(256, Math.max(64, input.waterGrid))) : 144;
  return {
    ok: true,
    errors: [],
    value: {
      schemaVersion: SCENARIO_SCHEMA_VERSION,
      simulationVersion: typeof input.simulationVersion === 'string' ? input.simulationVersion.slice(0, 20) : SIMULATION_VERSION,
      id: typeof input.id === 'string' ? input.id.slice(0, 40) : makeId(),
      name: typeof input.name === 'string' ? input.name.slice(0, 80) : 'Imported scenario',
      disaster,
      createdAt: typeof input.createdAt === 'string' ? input.createdAt.slice(0, 40) : new Date().toISOString(),
      environment,
      params: values,
      waterGrid: grid,
    },
  };
}

function pick(src: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (src[k] !== undefined) out[k] = src[k];
  return out;
}

export function parseScenarioJSON(text: string): ValidationResult<Scenario> {
  try {
    return validateScenario(JSON.parse(text));
  } catch {
    return { ok: false, errors: ['File is not valid JSON.'] };
  }
}

// ---- Local scenario library ----

export function listScenarios(): Scenario[] {
  const raw = loadJSON<unknown[]>(STORAGE_KEYS.scenarios, []);
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => validateScenario(r)).filter((r) => r.ok).map((r) => r.value as Scenario);
}

export function saveScenario(s: Scenario): Scenario[] {
  const list = listScenarios().filter((x) => x.id !== s.id);
  list.unshift(s);
  saveJSON(STORAGE_KEYS.scenarios, list.slice(0, 50));
  return list;
}

export function deleteScenario(id: string): Scenario[] {
  const list = listScenarios().filter((x) => x.id !== id);
  saveJSON(STORAGE_KEYS.scenarios, list);
  return list;
}

export function duplicateScenario(id: string): Scenario[] {
  const src = listScenarios().find((x) => x.id === id);
  if (!src) return listScenarios();
  return saveScenario({ ...src, id: makeId(), name: `${src.name} (copy)`.slice(0, 80), createdAt: new Date().toISOString() });
}

// ---- Saved runs (for comparison) ----

export function listRuns(): SavedRun[] {
  const raw = loadJSON<SavedRun[]>(STORAGE_KEYS.runs, []);
  return Array.isArray(raw) ? raw.filter((r) => r && r.summary && Array.isArray(r.series) && validateScenario(r.scenario).ok) : [];
}

export function saveRun(run: SavedRun): SavedRun[] {
  const list = [run, ...listRuns().filter((r) => r.id !== run.id)].slice(0, 12);
  saveJSON(STORAGE_KEYS.runs, list);
  return list;
}

export function deleteRun(id: string): SavedRun[] {
  const list = listRuns().filter((r) => r.id !== id);
  saveJSON(STORAGE_KEYS.runs, list);
  return list;
}
