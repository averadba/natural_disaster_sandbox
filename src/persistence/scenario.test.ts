import { beforeEach, describe, expect, it } from 'vitest';
import { createScenario, deleteScenario, duplicateScenario, listScenarios, parseScenarioJSON, saveScenario, SCENARIO_SCHEMA_VERSION, validateScenario } from './scenario';
import { DEFAULT_ENVIRONMENT } from '../disasters/shared/environment';
import { DEFAULT_HURRICANE_PARAMS } from '../disasters/hurricane/params';
import { DEFAULT_VOLCANO_PARAMS } from '../disasters/volcano/params';
import { environmentFor } from '../disasters/modules';
import { DEFAULT_TSUNAMI_PARAMS } from '../disasters/tsunami/params';
import { seriesToCSV } from './exporters';

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? (this.m.get(k) as string) : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
});

describe('scenario persistence', () => {
  it('round-trips a scenario through JSON', () => {
    const s = createScenario('Test', 'tsunami', DEFAULT_ENVIRONMENT, DEFAULT_TSUNAMI_PARAMS, 144);
    const r = parseScenarioJSON(JSON.stringify(s));
    expect(r.ok).toBe(true);
    expect(r.value?.environment).toEqual(s.environment);
    expect(r.value?.params).toEqual(s.params);
    expect(r.value?.schemaVersion).toBe(SCENARIO_SCHEMA_VERSION);
  });

  it('round-trips a hurricane scenario and rejects unimplemented disasters', () => {
    const s = createScenario('Storm', 'hurricane', DEFAULT_ENVIRONMENT, DEFAULT_HURRICANE_PARAMS, 144);
    const res = parseScenarioJSON(JSON.stringify(s));
    expect(res.value).toEqual(s);
    expect(validateScenario({ ...s, disaster: 'tornado' }).ok).toBe(false);
    expect(validateScenario({ ...s, disaster: 'toString' }).ok).toBe(false);
  });

  it('round-trips a volcano scenario and gives it a volcano when missing', () => {
    const s = createScenario('Eruption', 'volcano', environmentFor('volcano', DEFAULT_ENVIRONMENT), DEFAULT_VOLCANO_PARAMS, 144);
    expect(parseScenarioJSON(JSON.stringify(s)).value).toEqual(s);
    const flat = validateScenario({ ...s, environment: { ...s.environment, volcanoHeight: 0 } });
    expect(flat.value?.environment.volcanoHeight).toBeGreaterThan(0);
  });

  it('saves, lists, duplicates and deletes scenarios', () => {
    const s = createScenario('A', 'tsunami', DEFAULT_ENVIRONMENT, DEFAULT_TSUNAMI_PARAMS, 144);
    saveScenario(s);
    expect(listScenarios()).toHaveLength(1);
    duplicateScenario(s.id);
    const list = listScenarios();
    expect(list).toHaveLength(2);
    expect(list.some((x) => x.name === 'A (copy)')).toBe(true);
    deleteScenario(s.id);
    expect(listScenarios()).toHaveLength(1);
  });

  it('rejects invalid JSON and wrong shapes', () => {
    expect(parseScenarioJSON('{not json').ok).toBe(false);
    expect(validateScenario(null).ok).toBe(false);
    expect(validateScenario({ schemaVersion: 99, disaster: 'tsunami', environment: {}, params: {} }).ok).toBe(false);
    expect(validateScenario({ schemaVersion: 1, disaster: 'meteor', environment: {}, params: {} }).ok).toBe(false);
  });

  it('rejects unknown enumerations and non-numeric values', () => {
    const base = createScenario('B', 'tsunami', DEFAULT_ENVIRONMENT, DEFAULT_TSUNAMI_PARAMS, 144);
    expect(validateScenario({ ...base, environment: { ...base.environment, type: 'mars' } }).ok).toBe(false);
    expect(validateScenario({ ...base, params: { ...base.params, waveHeight: 'huge' } }).ok).toBe(false);
    expect(validateScenario({ ...base, environment: { ...base.environment, material: 'adamantium' } }).ok).toBe(false);
  });

  it('clamps out-of-range numbers and drops unknown keys', () => {
    const base = createScenario('C', 'tsunami', DEFAULT_ENVIRONMENT, DEFAULT_TSUNAMI_PARAMS, 9999);
    const r = validateScenario({ ...base, evil: '<script>', params: { ...base.params, waveHeight: 1e6, waveCount: 50 } });
    expect(r.ok).toBe(true);
    expect(r.value?.params.waveHeight).toBeLessThanOrEqual(24);
    expect(r.value?.params.waveCount).toBe(6);
    expect(r.value?.waterGrid).toBe(256);
    expect((r.value as unknown as Record<string, unknown>).evil).toBeUndefined();
  });
});

describe('CSV export', () => {
  it('writes a header and one row per sample', () => {
    const csv = seriesToCSV([
      { t: 1, floodedArea: 0.5, maxDepth: 1.25, buildingsAffected: 3, buildingsDestroyed: 0, maxVelocity: 2.5, meanVelocity: 1, inland: 40 },
      { t: 2, floodedArea: 1, maxDepth: 2, buildingsAffected: 5, buildingsDestroyed: 1, maxVelocity: 3, meanVelocity: 1.5, inland: 80 },
    ]);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain('flooded_area_ha');
    expect(lines).toHaveLength(3);
    expect(lines[1].split(',')).toHaveLength(8);
  });
});
