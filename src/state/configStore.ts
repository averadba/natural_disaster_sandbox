import { create } from 'zustand';
import type { EnvironmentConfig } from '../engine/environment/types';
import { DEFAULT_ENVIRONMENT, DEFAULT_TSUNAMI_PARAMS, TSUNAMI_PRESETS, sanitizeEnvironment, sanitizeTsunamiParams, type TsunamiParams } from '../disasters/tsunami/params';
import type { DisasterId } from '../disasters/types';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../persistence/storage';
import { randomSeedString } from '../core/rng';

interface ConfigState {
  disaster: DisasterId;
  environment: EnvironmentConfig;
  params: TsunamiParams;
  presetId: string | null;
  advanced: boolean;
  setParam: <K extends keyof TsunamiParams>(key: K, value: TsunamiParams[K]) => void;
  setEnvironment: (patch: Partial<EnvironmentConfig>) => void;
  applyPreset: (id: string) => void;
  randomizeSeed: () => void;
  setAdvanced: (v: boolean) => void;
  load: (environment: EnvironmentConfig, params: TsunamiParams) => void;
  resetDefaults: () => void;
}

const stored = loadJSON<{ environment?: EnvironmentConfig; params?: TsunamiParams } | null>(STORAGE_KEYS.config, null);
const initialEnv = sanitizeEnvironment({ ...DEFAULT_ENVIRONMENT, ...(stored?.environment ?? {}) });
const initialParams = sanitizeTsunamiParams({ ...DEFAULT_TSUNAMI_PARAMS, ...(stored?.params ?? {}) }, initialEnv);

export const useConfig = create<ConfigState>((set, get) => ({
  disaster: 'tsunami',
  environment: initialEnv,
  params: initialParams,
  presetId: stored ? null : 'major',
  advanced: false,
  setParam: (key, value) =>
    set((s) => ({ params: sanitizeTsunamiParams({ ...s.params, [key]: value }, s.environment), presetId: null })),
  setEnvironment: (patch) =>
    set((s) => {
      const environment = sanitizeEnvironment({ ...s.environment, ...patch });
      return { environment, params: sanitizeTsunamiParams(s.params, environment), presetId: null };
    }),
  applyPreset: (id) => {
    const p = TSUNAMI_PRESETS.find((x) => x.id === id);
    if (!p) return;
    const s = get();
    const environment = sanitizeEnvironment({ ...s.environment, barriers: false, ...(p.environment ?? {}) });
    set({ environment, params: sanitizeTsunamiParams({ ...DEFAULT_TSUNAMI_PARAMS, ...p.params }, environment), presetId: id });
  },
  randomizeSeed: () => set((s) => ({ environment: { ...s.environment, seed: randomSeedString() } })),
  setAdvanced: (v) => set({ advanced: v }),
  load: (environment, params) => {
    const env = sanitizeEnvironment(environment);
    set({ environment: env, params: sanitizeTsunamiParams(params, env), presetId: null });
  },
  resetDefaults: () => set({ environment: DEFAULT_ENVIRONMENT, params: DEFAULT_TSUNAMI_PARAMS, presetId: 'major' }),
}));

useConfig.subscribe((s) => saveJSON(STORAGE_KEYS.config, { environment: s.environment, params: s.params }));
