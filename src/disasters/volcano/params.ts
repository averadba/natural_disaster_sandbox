import type { EnvironmentConfig } from '../../engine/environment/types';
import { clampParams, ENVIRONMENT_PARAM_DEFS, VOLCANO_HEIGHT_RANGE } from '../shared/environment';
import type { ParamDef, Preset } from '../types';

export type VolcanoParams = {
  /** Height of the eruption column at its peak (km); 0 = no sustained column. */
  plumeHeight: number;
  /** Total dry ash thickness 500 m downwind of the vent (cm). */
  ashThickness: number;
  windSpeed: number;
  /** Direction the wind blows towards (degrees from seaward, positive towards +x). */
  windHeading: number;
  /** Bombs thrown out per second at the peak. */
  bombRate: number;
  /** Fastest ejection speed (m/s). */
  ejectionSpeed: number;
  /** Peak lava effusion rate (m³/s). */
  effusionRate: number;
  /** log₁₀ of the lava viscosity at the vent (Pa·s). */
  lavaViscosity: number;
  /** Distance from the summit to a fissure on the seaward flank (m); 0 = summit crater. */
  fissureDistance: number;
  /** Volume of each pyroclastic flow (thousand m³ of ash cloud). */
  pdcVolume: number;
  pdcCount: number;
  /** Basal friction coefficient of the pyroclastic flow. */
  pdcFriction: number;
  /** Mudflow volume (thousand m³); 0 = no rain-triggered mudflow. */
  laharVolume: number;
  duration: number;
};

export const DEFAULT_VOLCANO_PARAMS: VolcanoParams = {
  plumeHeight: 14,
  ashThickness: 12,
  windSpeed: 8,
  windHeading: 20,
  bombRate: 4,
  ejectionSpeed: 85,
  effusionRate: 40,
  lavaViscosity: 3.5,
  fissureDistance: 0,
  pdcVolume: 1500,
  pdcCount: 1,
  pdcFriction: 0.08,
  laharVolume: 0,
  duration: 480,
};

export const VOLCANO_PARAM_DEFS: ParamDef[] = [
  { key: 'plumeHeight', label: 'Ash column height', group: 'eruption', target: 'params', kind: 'number', min: 0, max: 35, step: 1, unit: 'km', help: 'Peak height of the eruption column. It sets the erupted magma rate (Mastin et al. 2009) and how dark the sky gets. The column is drawn shorter than its real height.' },
  { key: 'ashThickness', label: 'Ashfall downwind', group: 'eruption', target: 'params', kind: 'number', min: 0, max: 100, step: 1, unit: 'cm', help: 'Total dry ash 500 m downwind of the vent. Roofs start failing at roughly 20–40 cm. This is a setting, not a prediction from column height.' },
  { key: 'windSpeed', label: 'Wind speed aloft', group: 'eruption', target: 'params', kind: 'number', min: 0, max: 30, step: 1, unit: 'm/s', help: 'Strong wind concentrates the ash on one side of the volcano.' },
  { key: 'windHeading', label: 'Wind blows towards', group: 'eruption', target: 'params', kind: 'number', min: -180, max: 180, step: 5, unit: '°', help: '0° = over the town and out to sea. ±180° = inland, away from the town.' },
  { key: 'bombRate', label: 'Volcanic bombs', group: 'eruption', target: 'params', kind: 'number', min: 0, max: 12, step: 0.5, unit: '/s', help: 'Blocks of rock thrown out of the vent. They damage what they hit and can start fires.' },
  { key: 'ejectionSpeed', label: 'Ejection speed', group: 'eruption', target: 'params', kind: 'number', min: 20, max: 150, step: 5, unit: 'm/s', advanced: true, help: 'Fastest launch speed of volcanic bombs; sets how far they reach.' },
  { key: 'effusionRate', label: 'Lava output', group: 'flow', target: 'params', kind: 'number', min: 0, max: 250, step: 5, unit: 'm³/s', help: 'Peak rate at which lava pours out. Lava moves 60× faster than in reality so that hours of flow fit into the run.' },
  { key: 'lavaViscosity', label: 'Lava viscosity (log₁₀)', group: 'flow', target: 'params', kind: 'number', min: 2, max: 6, step: 0.1, unit: 'Pa·s', help: '2–3 = runny Hawaiian basalt that spreads thin and far. 5–6 = sticky lava that piles up near the vent.' },
  { key: 'fissureDistance', label: 'Vent distance from summit', group: 'flow', target: 'params', kind: 'number', min: 0, max: 360, step: 20, unit: 'm', help: '0 = lava overflows the summit crater. Larger values open a fissure lower on the flank, closer to the town.' },
  { key: 'pdcCount', label: 'Pyroclastic flows', group: 'flow', target: 'params', kind: 'number', min: 0, max: 3, step: 1, help: 'Number of hot, fast avalanches of ash and gas.' },
  { key: 'pdcVolume', label: 'Pyroclastic flow volume', group: 'flow', target: 'params', kind: 'number', min: 200, max: 6000, step: 100, unit: '10³ m³', illustrative: true, help: 'Volume of each expanded ash cloud. Larger flows run farther.' },
  { key: 'pdcFriction', label: 'Pyroclastic flow friction', group: 'flow', target: 'params', kind: 'number', min: 0.02, max: 0.3, step: 0.01, illustrative: true, advanced: true, help: 'Lower friction makes flows run farther over flat ground.' },
  { key: 'laharVolume', label: 'Mudflow (lahar) volume', group: 'flow', target: 'params', kind: 'number', min: 0, max: 400, step: 10, unit: '10³ m³', help: 'Rain late in the eruption washes ash off the slopes. 0 = no mudflow.' },
  { key: 'duration', label: 'Simulation duration', group: 'simulation', target: 'params', kind: 'number', min: 300, max: 1200, step: 30, unit: 's', illustrative: true, help: 'The stages of the eruption are spread over this time.' },
  { key: 'volcanoHeight', label: 'Volcano height', group: 'environment', target: 'environment', kind: 'number', ...VOLCANO_HEIGHT_RANGE, step: 10, unit: 'm', regenerates: true, help: 'Height of the cone above its base. Taller cones have steeper slopes and faster flows.' },
  ...ENVIRONMENT_PARAM_DEFS,
];

/** Turns every hazard off, so a scenario lists only what it uses. */
const QUIET: Partial<VolcanoParams> = { plumeHeight: 2, ashThickness: 0, bombRate: 0, effusionRate: 0, pdcCount: 0, laharVolume: 0 };

export const VOLCANO_PRESETS: Preset<VolcanoParams>[] = [
  { id: 'full-eruption', name: 'Full eruption', description: 'Ash, bombs, lava and one pyroclastic flow that sweeps into the town.', params: {} },
  { id: 'strombolian', name: 'Strombolian fountains', description: 'Glowing bombs and a short lava flow; the town is mostly spared.', params: { ...QUIET, plumeHeight: 4, ashThickness: 1, bombRate: 9, ejectionSpeed: 65, effusionRate: 10 } },
  { id: 'lava-flood', name: 'Runny lava flood', description: 'Fast, fluid basalt pours from the summit and spreads through the town.', params: { ...QUIET, plumeHeight: 3, bombRate: 2, ejectionSpeed: 50, effusionRate: 100, lavaViscosity: 2.5, duration: 600 } },
  { id: 'flank-fissure', name: 'Fissure near the town', description: 'The flank splits open low down and lava enters the streets within minutes.', params: { ...QUIET, plumeHeight: 3, bombRate: 1.5, ejectionSpeed: 35, effusionRate: 80, lavaViscosity: 3, fissureDistance: 320 } },
  { id: 'vulcanian', name: 'Vulcanian bombardment', description: 'Violent blasts throw blocks across the town and start fires.', params: { ...QUIET, plumeHeight: 10, ashThickness: 6, bombRate: 12, ejectionSpeed: 150 } },
  { id: 'ash-burial', name: 'Ash burial', description: 'Wind carries 60 cm of ash straight over the town; roofs collapse in the dark.', params: { ...QUIET, plumeHeight: 22, ashThickness: 60, windSpeed: 15, windHeading: 0, bombRate: 2 } },
  { id: 'plinian', name: 'Plinian catastrophe', description: '32 km column that collapses into three large pyroclastic flows.', params: { ...QUIET, plumeHeight: 32, ashThickness: 45, windSpeed: 12, windHeading: 10, bombRate: 6, ejectionSpeed: 130, pdcCount: 3, pdcVolume: 4500, pdcFriction: 0.05 } },
  { id: 'lahar', name: 'Rain-triggered mudflow', description: 'A modest eruption, then heavy rain sends a lahar down the gullies.', params: { ...QUIET, plumeHeight: 9, ashThickness: 10, bombRate: 1, laharVolume: 250 } },
];

export function sanitizeVolcanoParams(p: VolcanoParams, _env: EnvironmentConfig): VolcanoParams {
  const out = clampParams(p, VOLCANO_PARAM_DEFS, DEFAULT_VOLCANO_PARAMS);
  out.pdcCount = Math.round(out.pdcCount);
  return out;
}
