import { hurricaneModule } from './hurricane';
import { tsunamiModule } from './tsunami';
import { volcanoModule } from './volcano';
import { DEFAULT_VOLCANO_HEIGHT, sanitizeEnvironment } from './shared/environment';
import type { EnvironmentConfig } from '../engine/environment/types';
import type { DisasterModule } from './types';

/** Implemented disaster modules. Each must also be marked available in `registry.ts`. */
const MODULES = { tsunami: tsunamiModule, hurricane: hurricaneModule, volcano: volcanoModule };

export type ActiveDisasterId = keyof typeof MODULES;

export function isActiveDisaster(id: unknown): id is ActiveDisasterId {
  return typeof id === 'string' && Object.hasOwn(MODULES, id);
}

/** Repairs an environment and makes sure a volcano exists exactly when the disaster needs one. */
export function environmentFor(id: ActiveDisasterId, env: EnvironmentConfig): EnvironmentConfig {
  const volcanoHeight = id === 'volcano' ? env.volcanoHeight || DEFAULT_VOLCANO_HEIGHT : 0;
  return sanitizeEnvironment({ ...env, volcanoHeight });
}

export function getDisasterModule(id: ActiveDisasterId): DisasterModule {
  return MODULES[id] as unknown as DisasterModule;
}
