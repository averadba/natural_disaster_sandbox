import { create } from 'zustand';
import type { EnvironmentConfig } from '../engine/environment/types';
import { DEFAULT_ENVIRONMENT } from '../disasters/shared/environment';
import { environmentFor, getDisasterModule, isActiveDisaster, type ActiveDisasterId } from '../disasters/modules';
import type { ParamValues } from '../disasters/types';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../persistence/storage';
import { randomSeedString } from '../core/rng';

interface ConfigState {
  disaster: ActiveDisasterId;
  environment: EnvironmentConfig;
  /** Parameters of the active disaster. */
  params: ParamValues;
  presetId: string | null;
  advanced: boolean;
  /** Switches disaster and applies its default preset; environment settings are kept, plus or minus the volcano. */
  setDisaster: (id: ActiveDisasterId) => void;
  setParam: (key: string, value: number) => void;
  setEnvironment: (patch: Partial<EnvironmentConfig>) => void;
  applyPreset: (id: string) => void;
  randomizeSeed: () => void;
  setAdvanced: (v: boolean) => void;
  load: (disaster: ActiveDisasterId, environment: EnvironmentConfig, params: ParamValues) => void;
  resetDefaults: () => void;
}

const stored = loadJSON<{ disaster?: unknown; environment?: EnvironmentConfig; params?: ParamValues } | null>(STORAGE_KEYS.config, null);
const initialDisaster: ActiveDisasterId = isActiveDisaster(stored?.disaster) ? stored.disaster : 'tsunami';
const initialEnv = environmentFor(initialDisaster, { ...DEFAULT_ENVIRONMENT, ...(stored?.environment ?? {}) });

function complete(disaster: ActiveDisasterId, params: ParamValues, environment: EnvironmentConfig): ParamValues {
  const mod = getDisasterModule(disaster);
  return mod.sanitize({ ...mod.defaultParams, ...params }, environment);
}

export const useConfig = create<ConfigState>((set, get) => ({
  disaster: initialDisaster,
  environment: initialEnv,
  params: complete(initialDisaster, stored?.params ?? {}, initialEnv),
  presetId: stored ? null : getDisasterModule(initialDisaster).defaultPresetId,
  advanced: false,
  setDisaster: (id) => {
    if (id === get().disaster) return;
    set((s) => {
      const environment = environmentFor(id, s.environment);
      return { disaster: id, environment, params: complete(id, {}, environment), presetId: null };
    });
    get().applyPreset(getDisasterModule(id).defaultPresetId);
  },
  setParam: (key, value) => set((s) => ({ params: complete(s.disaster, { ...s.params, [key]: value }, s.environment), presetId: null })),
  setEnvironment: (patch) =>
    set((s) => {
      const environment = environmentFor(s.disaster, { ...s.environment, ...patch });
      return { environment, params: complete(s.disaster, s.params, environment), presetId: null };
    }),
  applyPreset: (id) => {
    const s = get();
    const p = getDisasterModule(s.disaster).presets.find((x) => x.id === id);
    if (!p) return;
    const environment = environmentFor(s.disaster, { ...s.environment, barriers: false, ...(p.environment ?? {}) });
    set({ environment, params: complete(s.disaster, p.params as ParamValues, environment), presetId: id });
  },
  randomizeSeed: () => set((s) => ({ environment: { ...s.environment, seed: randomSeedString() } })),
  setAdvanced: (v) => set({ advanced: v }),
  load: (disaster, environment, params) => {
    const env = environmentFor(disaster, environment);
    set({ disaster, environment: env, params: complete(disaster, params, env), presetId: null });
  },
  resetDefaults: () => {
    set({ environment: DEFAULT_ENVIRONMENT });
    get().applyPreset(getDisasterModule(get().disaster).defaultPresetId);
  },
}));

useConfig.subscribe((s) => saveJSON(STORAGE_KEYS.config, { disaster: s.disaster, environment: s.environment, params: s.params }));
