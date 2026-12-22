import { GRAVITY } from '../../core/units';
import { clamp } from '../../core/math';
import type { MaterialType } from '../environment/types';

/**
 * Damage from volcanic hazards. Load thresholds follow the ranges reported after real
 * eruptions (e.g. Spence et al. 2005 for ash on roofs, Baxter et al. 2005 for pyroclastic
 * currents), but the curves and the material ranking are illustrative.
 */

/** Ash load (kPa) at which roofs start failing in numbers. */
const ROOF_STRENGTH: Record<MaterialType, number> = { wood: 2.5, masonry: 3.5, steel: 4.5, 'reinforced-concrete': 8 };
/** Dynamic pressure (kPa) that wrecks a building of each material. */
const BLAST_STRENGTH: Record<MaterialType, number> = { wood: 4, masonry: 7, steel: 14, 'reinforced-concrete': 22 };
/** Damage per simulated second while hot lava leans on a building. */
const LAVA_RATE: Record<MaterialType, number> = { wood: 0.1, masonry: 0.03, steel: 0.025, 'reinforced-concrete': 0.012 };
/** Impact energy (J) that does serious local damage. */
const IMPACT_STRENGTH: Record<MaterialType, number> = { wood: 1.5e6, masonry: 4e6, steel: 6e6, 'reinforced-concrete': 1.2e7 };
/** Damage level at which a fire has consumed what can burn. */
const FIRE_LIMIT: Record<MaterialType, number> = { wood: 0.95, masonry: 0.55, steel: 0.4, 'reinforced-concrete': 0.3 };
export const FIRE_RATE = 0.012; // 1/s

export function ashLoad(thickness: number, density: number): number {
  return (thickness * density * GRAVITY) / 1000;
}

/** Ash brings down roofs, so tall buildings keep most of their structure. */
export function ashDamageIndex(load: number, material: MaterialType, quality: number, height: number): number {
  const r = load / (ROOF_STRENGTH[material] * quality);
  return (0.9 / (1 + height / 25)) * Math.pow(clamp((r - 0.5) / 1.1, 0, 1), 1.5);
}

export function dynamicPressure(density: number, speed: number): number {
  return (0.5 * density * speed * speed) / 1000;
}

/** Damage from the strongest dynamic pressure (kPa) so far. */
export function blastDamageIndex(pressure: number, material: MaterialType, quality: number): number {
  const r = pressure / (BLAST_STRENGTH[material] * quality);
  return 0.97 * Math.pow(clamp((r - 0.2) / 1.1, 0, 1), 1.2);
}

export function lavaDamageRate(depth: number, material: MaterialType, quality: number): number {
  return (LAVA_RATE[material] / quality) * clamp(depth, 0, 3);
}

export function impactDamage(energy: number, material: MaterialType, quality: number, area: number): number {
  // Large buildings lose a smaller share of themselves to one hit.
  return 0.5 * clamp(energy / (IMPACT_STRENGTH[material] * quality), 0, 1.6) * clamp(150 / area, 0.1, 1);
}

export function fireLimit(material: MaterialType): number {
  return FIRE_LIMIT[material];
}
