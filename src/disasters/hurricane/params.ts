import type { EnvironmentConfig } from '../../engine/environment/types';
import { clampParams, ENVIRONMENT_PARAM_DEFS } from '../shared/environment';
import type { ParamDef, Preset } from '../types';

export type HurricaneParams = {
  /** Maximum sustained wind anywhere in the storm (m/s). */
  maxWind: number;
  /** Radius of maximum wind (km). */
  stormRadius: number;
  /** Translation speed of the storm, moving straight inland (m/s). */
  forwardSpeed: number;
  /** Distance from the eye's track to this coast (km); + puts the coast on the strong, onshore-wind side. */
  trackOffset: number;
  /** Wind-driven surge at the worst-hit point of the coast (m). */
  surgeHeight: number;
  /** Constant tide level added to the surge (m). */
  tideLevel: number;
  /** Peak offshore significant wave height (m). */
  waveHeight: number;
  /** Peak wave period (s). */
  wavePeriod: number;
  /** Peak rain rate near the eyewall (mm/h). */
  rainRate: number;
  /** Share of rain that stays on the surface instead of soaking in or draining (0..1). */
  runoff: number;
  /** Total simulated duration (s). */
  duration: number;
};

export const DEFAULT_HURRICANE_PARAMS: HurricaneParams = {
  maxWind: 54,
  stormRadius: 35,
  forwardSpeed: 6,
  trackOffset: 35,
  surgeHeight: 3.5,
  tideLevel: 0.3,
  waveHeight: 4,
  wavePeriod: 14,
  rainRate: 35,
  runoff: 0.25,
  duration: 540,
};

export const HURRICANE_PARAM_DEFS: ParamDef[] = [
  { key: 'maxWind', label: 'Maximum sustained wind', group: 'storm', target: 'params', kind: 'number', min: 20, max: 85, step: 1, unit: 'm/s', help: 'Strongest 1-minute wind in the storm; sets the Saffir–Simpson category. Surge and waves are separate settings because they also depend on the sea floor and storm size.' },
  { key: 'trackOffset', label: 'Eye track offset', group: 'storm', target: 'params', kind: 'number', min: -150, max: 150, step: 5, unit: 'km', help: '0 = the eye passes directly overhead. Positive puts this coast on the right of the track (northern hemisphere), where winds blow onshore. Negative puts it on the left, where winds blow offshore.' },
  { key: 'stormRadius', label: 'Radius of maximum wind', group: 'storm', target: 'params', kind: 'number', min: 10, max: 80, step: 5, unit: 'km', help: 'Distance from the eye centre to the strongest winds.' },
  { key: 'forwardSpeed', label: 'Forward speed', group: 'storm', target: 'params', kind: 'number', min: 2, max: 14, step: 0.5, unit: 'm/s', help: 'Slow storms take longer to pass and drop far more rain.' },
  { key: 'rainRate', label: 'Peak rain rate', group: 'storm', target: 'params', kind: 'number', min: 0, max: 120, step: 5, unit: 'mm/h', help: 'Rain rate near the eyewall; falls off in the outer bands.' },
  { key: 'runoff', label: 'Surface runoff share', group: 'storm', target: 'params', kind: 'number', min: 0, max: 1, step: 0.05, illustrative: true, advanced: true, help: 'Share of the rain that stays on the surface; the rest soaks in or drains away.' },
  { key: 'surgeHeight', label: 'Peak storm surge', group: 'wave', target: 'params', kind: 'number', min: 0, max: 9, step: 0.25, unit: 'm', help: 'Wind-driven rise of the sea at the worst-hit point of the coast. The level here depends on the eye track offset. The low-pressure rise is added on top.' },
  { key: 'tideLevel', label: 'Tide level', group: 'wave', target: 'params', kind: 'number', min: -1.5, max: 2, step: 0.1, unit: 'm', help: 'Surge on top of a high tide floods much farther.' },
  { key: 'waveHeight', label: 'Storm wave height', group: 'wave', target: 'params', kind: 'number', min: 0, max: 10, step: 0.5, unit: 'm', help: 'Peak offshore significant wave height. Capped at 40% of offshore depth for numerical stability.' },
  { key: 'wavePeriod', label: 'Wave period', group: 'wave', target: 'params', kind: 'number', min: 10, max: 22, step: 1, unit: 's', advanced: true, help: 'Time between wave crests. Shorter waves are smoothed out by the simulation grid.' },
  { key: 'duration', label: 'Simulation duration', group: 'simulation', target: 'params', kind: 'number', min: 240, max: 1200, step: 30, unit: 's', illustrative: true, help: 'The whole passage of the storm (many hours) is compressed into this time.' },
  ...ENVIRONMENT_PARAM_DEFS,
];

export const HURRICANE_PRESETS: Preset<HurricaneParams>[] = [
  { id: 'category-1', name: 'Category 1 landfall', description: '38 m/s winds and a 1.5 m surge — shorefront flooding, trees down.', params: { maxWind: 38, surgeHeight: 1.5, waveHeight: 2.5, rainRate: 20 } },
  { id: 'category-3', name: 'Major hurricane (Cat 3)', description: '54 m/s winds and a 3.5 m surge at the right-hand eyewall.', params: {} },
  { id: 'category-5', name: 'Category 5 catastrophe', description: '76 m/s winds, 6.5 m surge and 6 m waves — widespread destruction.', params: { maxWind: 76, stormRadius: 30, trackOffset: 30, surgeHeight: 6.5, waveHeight: 6, rainRate: 45 } },
  { id: 'eye-overhead', name: 'Eye passes overhead', description: 'Cat 4 direct hit: eyewall, sudden calm, then winds from the opposite side.', params: { maxWind: 62, stormRadius: 40, trackOffset: 0, surgeHeight: 4.5, waveHeight: 5, rainRate: 40 } },
  { id: 'slow-rainmaker', name: 'Slow-moving rainmaker', description: 'Weak winds but a crawling storm — flooding mostly from rain.', params: { maxWind: 34, stormRadius: 50, forwardSpeed: 2.5, trackOffset: 50, surgeHeight: 1, waveHeight: 2, rainRate: 40, duration: 720 } },
  { id: 'high-tide', name: 'High-tide landfall', description: 'The Cat 3 storm arriving on a 1.5 m spring tide.', params: { tideLevel: 1.5 } },
  { id: 'seawall', name: 'Seawall defence', description: 'The Cat 3 storm against a 6 m seawall.', params: {}, environment: { barriers: true, barrierHeight: 6 } },
  { id: 'offshore-wind', name: 'Weak side (sea recedes)', description: 'Eye passes to the right: offshore winds push the sea away from the coast.', params: { trackOffset: -35, surgeHeight: 6, tideLevel: 0 } },
];

export function sanitizeHurricaneParams(p: HurricaneParams, env: EnvironmentConfig): HurricaneParams {
  const out = clampParams(p, HURRICANE_PARAM_DEFS, DEFAULT_HURRICANE_PARAMS);
  out.waveHeight = Math.min(out.waveHeight, 0.4 * env.waterDepth);
  return out;
}
