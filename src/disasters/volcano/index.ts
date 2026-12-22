import type { DisasterModule } from '../types';
import { DEFAULT_VOLCANO_PARAMS, sanitizeVolcanoParams, VOLCANO_PARAM_DEFS, VOLCANO_PRESETS, type VolcanoParams } from './params';
import { VolcanoSimulation } from './VolcanoSimulation';

export const volcanoModule: DisasterModule<VolcanoParams> = {
  id: 'volcano',
  name: 'Volcanic eruption',
  tagline: 'Ash, bombs, lava, pyroclastic flows and mudflows',
  available: true,
  defaultParams: DEFAULT_VOLCANO_PARAMS,
  paramDefs: VOLCANO_PARAM_DEFS,
  presets: VOLCANO_PRESETS,
  defaultPresetId: 'full-eruption',
  waveGroupTitle: 'Run',
  summarize: (p) => [`column ${p.plumeHeight} km`, p.effusionRate > 0 && `lava ${p.effusionRate} m³/s`, p.pdcCount > 0 && `${p.pdcCount}× pyroclastic`, p.laharVolume > 0 && 'lahar'].filter(Boolean).join(' · '),
  sanitize: sanitizeVolcanoParams,
  createSimulation: (world, params, env, options) => new VolcanoSimulation(world, sanitizeVolcanoParams(params, env), env, options),
};
