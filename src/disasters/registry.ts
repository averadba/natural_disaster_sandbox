import type { DisasterInfo } from './types';

/**
 * Registry of disaster modules. Only modules with `available: true` have an implementation;
 * the rest are roadmap entries that share the same DisasterModule contract (see ARCHITECTURE.md).
 */
export const DISASTERS: readonly DisasterInfo[] = [
  { id: 'tsunami', name: 'Tsunami', available: true, phase: 'Available' },
  { id: 'flood', name: 'Flood', available: false, phase: 'Planned' },
  { id: 'hurricane', name: 'Hurricane', available: true, phase: 'Available' },
  { id: 'tornado', name: 'Tornado', available: false, phase: 'Planned' },
  { id: 'earthquake', name: 'Earthquake', available: false, phase: 'Planned' },
  { id: 'wildfire', name: 'Wildfire', available: false, phase: 'Planned' },
  { id: 'volcano', name: 'Volcanic eruption', available: true, phase: 'Available' },
  { id: 'landslide', name: 'Landslide', available: false, phase: 'Planned' },
];
