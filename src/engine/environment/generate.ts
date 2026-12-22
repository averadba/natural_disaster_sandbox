import type { EnvironmentConfig, EnvironmentType, World } from './types';
import { volcanoShape } from '../terrain/volcano';
import { applyVolcano } from './applyVolcano';
import { generateCoastalCity } from './generators/coastalCity';
import { generateResidential } from './generators/residential';
import { generateRural } from './generators/rural';

export interface EnvironmentInfo {
  type: EnvironmentType;
  name: string;
  description: string;
  available: boolean;
}

export const ENVIRONMENTS: readonly EnvironmentInfo[] = [
  { type: 'coastal-city', name: 'Urban Coastal City', description: 'High-rises, commercial core, residential outskirts, canal, bridges, beach and coastal road.', available: true },
  { type: 'residential', name: 'Residential Neighborhood', description: 'Low-rise houses with driveways, residential streets, trees and community buildings.', available: true },
  { type: 'rural', name: 'Rural Coast', description: 'Agricultural fields, barns, scattered farmhouses and rural roads.', available: true },
  { type: 'tropical-forest', name: 'Tropical Forest', description: 'Dense tropical vegetation and natural waterways. (Planned — Phase 5)', available: false },
  { type: 'tropical-island', name: 'Mountainous Tropical Island', description: 'Fictional Caribbean-inspired island with mountains and coastal villages. (Planned — Phase 5)', available: false },
  { type: 'industrial-port', name: 'Industrial Port', description: 'Containers, cranes, warehouses, ships and docks. (Planned — Phase 5)', available: false },
];

/** Deterministically generates a world from its configuration (same config + seed ⇒ identical world). */
export function generateWorld(config: EnvironmentConfig): World {
  const world = generateLandscape(config);
  const volcano = volcanoShape(config);
  return volcano ? applyVolcano(world, volcano) : world;
}

function generateLandscape(config: EnvironmentConfig): World {
  switch (config.type) {
    case 'coastal-city':
      return generateCoastalCity(config);
    case 'residential':
      return generateResidential(config);
    case 'rural':
      return generateRural(config);
    default:
      throw new Error(`Environment "${config.type}" is not implemented yet.`);
  }
}
