import { hurricaneModule } from './hurricane';
import { tsunamiModule } from './tsunami';
import type { DisasterModule } from './types';

/** Implemented disaster modules. Each must also be marked available in `registry.ts`. */
const MODULES = { tsunami: tsunamiModule, hurricane: hurricaneModule };

export type ActiveDisasterId = keyof typeof MODULES;

export function isActiveDisaster(id: unknown): id is ActiveDisasterId {
  return typeof id === 'string' && Object.hasOwn(MODULES, id);
}

export function getDisasterModule(id: ActiveDisasterId): DisasterModule {
  return MODULES[id] as unknown as DisasterModule;
}
