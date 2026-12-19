import type { DisasterModule } from '../types';
import { DEFAULT_TSUNAMI_PARAMS, TSUNAMI_PARAM_DEFS, TSUNAMI_PRESETS, sanitizeTsunamiParams, type TsunamiParams } from './params';
import { TsunamiSimulation } from './TsunamiSimulation';

export const tsunamiModule: DisasterModule<TsunamiParams> = {
  id: 'tsunami',
  name: 'Tsunami',
  tagline: 'Terrain-aware coastal inundation with structural damage',
  available: true,
  defaultParams: DEFAULT_TSUNAMI_PARAMS,
  paramDefs: TSUNAMI_PARAM_DEFS,
  presets: TSUNAMI_PRESETS,
  defaultPresetId: 'major',
  waveGroupTitle: 'Wave characteristics',
  summarize: (p) => `H ${p.waveHeight} m × ${p.waveCount}`,
  sanitize: sanitizeTsunamiParams,
  createSimulation: (world, params, env, options) => new TsunamiSimulation(world, sanitizeTsunamiParams(params, env), env, options),
};

export type { TsunamiParams };
