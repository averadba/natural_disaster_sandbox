import { clamp } from '../../core/math';
import type { VolcanoShape } from '../environment/types';

/** Ash bulk density when dry and when soaked by rain (kg/m³). */
export const DRY_ASH_DENSITY = 1000;
export const WET_ASH_DENSITY = 1500;

/** Distance from the vent at which the configured ash thickness applies (m). */
export const ASH_REFERENCE_DISTANCE = 500;
/** Wind that fully sweeps the plume to one side (m/s). */
const STRONG_WIND = 15;

/**
 * Erupted magma flux (m³/s, dense-rock equivalent) sustaining a plume of height H (km):
 * the Mastin et al. (2009) relation H = 2.00·Q^0.241, inverted.
 */
export function eruptionRate(plumeHeightKm: number): number {
  return Math.pow(Math.max(0, plumeHeightKm) / 2, 1 / 0.241);
}

/**
 * Share of the reference ash thickness that lands at (x, z). Thickness decays exponentially
 * away from the vent (Pyle 1989) and more slowly downwind; the directional weighting is a
 * heuristic. Equals 1 at the reference distance directly downwind.
 */
export function ashShare(v: VolcanoShape, windSpeed: number, windHeading: number, x: number, z: number): number {
  const dx = x - v.x;
  const dz = z - v.z;
  const r = Math.hypot(dx, dz);
  const s = clamp(windSpeed / STRONG_WIND, 0, 1);
  const downwind = r > 1 ? (dx * Math.sin(windHeading) - dz * Math.cos(windHeading)) / r : 1;
  // Close to the vent coarse fragments fall on every side regardless of wind.
  const lean = s * downwind * clamp(r / 250, 0, 1);
  const decay = 350 + 650 * (1 + lean);
  const weight = Math.pow((1 + lean) / (1 + s), 1.5);
  return Math.min(3, weight * Math.exp((ASH_REFERENCE_DISTANCE - r) / decay));
}
