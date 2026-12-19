import type { DisasterModule } from '../types';
import { DEFAULT_HURRICANE_PARAMS, HURRICANE_PARAM_DEFS, HURRICANE_PRESETS, sanitizeHurricaneParams, type HurricaneParams } from './params';
import { HurricaneSimulation } from './HurricaneSimulation';
import { stormCategory } from './storm';

export const hurricaneModule: DisasterModule<HurricaneParams> = {
  id: 'hurricane',
  name: 'Hurricane',
  tagline: 'Landfall with storm surge, waves, rain and wind damage',
  available: true,
  defaultParams: DEFAULT_HURRICANE_PARAMS,
  paramDefs: HURRICANE_PARAM_DEFS,
  presets: HURRICANE_PRESETS,
  defaultPresetId: 'category-3',
  waveGroupTitle: 'Surge & waves',
  summarize: (p) => `${stormCategory(p.maxWind)} · surge ${p.surgeHeight} m`,
  sanitize: sanitizeHurricaneParams,
  createSimulation: (world, params, env, options) => new HurricaneSimulation(world, sanitizeHurricaneParams(params, env), env, options),
};
