import { GRAVITY } from '../../core/units';
import { clamp } from '../../core/math';
import type { BuildingType, MaterialType } from '../environment/types';

/**
 * Structural damage model (illustrative, inspired by tsunami fragility literature
 * that relates damage to inundation depth h and momentum flux h·v²).
 *
 * Hydrodynamic intensity per unit width (m³/s²):
 *     I = ½·g·h²  +  Cd·½·h·v²     (hydrostatic + drag terms; ×ρ gives N/m)
 * Capacity C (same units) depends on material, type, height and user multipliers.
 * Damage index D ∈ [0,1] accumulates with exposure time:
 *     dD/dt = k · max(0, I/C − r₀)^1.5
 * and is floored by an instantaneous overload term:
 *     D ≥ 0.95 · clamp((I/C − 0.8) / 1.5, 0, 1)
 * so very strong flows cause rapid failure while moderate flows need sustained exposure.
 */

export const DamageState = {
  Undamaged: 0,
  Minor: 1,
  Moderate: 2,
  Severe: 3,
  PartialCollapse: 4,
  Destroyed: 5,
} as const;
export type DamageState = (typeof DamageState)[keyof typeof DamageState];

export const DAMAGE_STATE_LABELS = ['Undamaged', 'Minor', 'Moderate', 'Severe', 'Partial collapse', 'Destroyed'] as const;
/** Lower bounds of the damage index D for states 1..5. */
export const DAMAGE_THRESHOLDS = [0.02, 0.15, 0.35, 0.6, 0.85] as const;

export const DRAG_COEFFICIENT = 2.0;
export const ONSET_RATIO = 0.35;
export const ACCUMULATION_RATE = 0.06; // 1/s

/** Base capacity by material (m³/s²). Illustrative values chosen so a ~2 m deep, 3 m/s flow is critical for light wood frame. */
export const MATERIAL_CAPACITY: Record<MaterialType, number> = {
  wood: 34,
  masonry: 70,
  steel: 150,
  'reinforced-concrete': 210,
};

const TYPE_FACTOR: Record<BuildingType, number> = {
  highrise: 1.6,
  commercial: 1.15,
  residential: 1.0,
  house: 0.85,
  industrial: 1.0,
  community: 1.1,
};

export function hydroIntensity(depth: number, speed: number): number {
  if (depth <= 0) return 0;
  return 0.5 * GRAVITY * depth * depth + DRAG_COEFFICIENT * 0.5 * depth * speed * speed;
}

export function buildingCapacity(material: MaterialType, type: BuildingType, height: number, resistance: number, durability: number): number {
  const heightFactor = 1 + 0.18 * Math.log2(Math.max(1, height / 8));
  return MATERIAL_CAPACITY[material] * TYPE_FACTOR[type] * heightFactor * resistance * durability;
}

/** Advances a damage index by dt seconds under intensity I against capacity C. */
export function advanceDamage(d: number, intensity: number, capacity: number, dt: number): number {
  if (intensity <= 0 || capacity <= 0) return d;
  const ratio = intensity / capacity;
  const excess = ratio - ONSET_RATIO;
  let next = d;
  if (excess > 0) next += ACCUMULATION_RATE * Math.pow(excess, 1.5) * dt;
  const floor = 0.95 * clamp((ratio - 0.8) / 1.5, 0, 1);
  return clamp(Math.max(next, floor), 0, 1);
}

export function damageState(d: number): DamageState {
  let s = 0;
  for (let i = 0; i < DAMAGE_THRESHOLDS.length; i++) if (d >= DAMAGE_THRESHOLDS[i]) s = i + 1;
  return s as DamageState;
}

/** Tree uprooting capacity (m³/s²) scaled by tree size and user resistance multiplier. */
export function treeCapacity(height: number, resistance: number): number {
  return 9 * (height / 10) * resistance;
}

/** Vehicles begin floating/sliding at roughly 0.5 m depth for passenger cars (illustrative). */
export const VEHICLE_CAPACITY = 4.2;
