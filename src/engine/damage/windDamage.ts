import { clamp } from '../../core/math';
import type { MaterialType } from '../environment/types';

/**
 * Wind damage (illustrative fragility curve, not an engineering model).
 *
 * Wind pressure scales with gust speed squared, so the load ratio is r = (V_g·k_z / V_c)²
 * where V_c is a critical gust for the material and k_z = (H/10)^0.11 accounts for stronger
 * wind at height. The damage index caused by the strongest gust so far is
 *     D_w = 0.95 · clamp((r − 0.65) / 1.55, 0, 1)^1.5
 */
export const CRITICAL_GUST: Record<MaterialType, number> = {
  wood: 62,
  masonry: 72,
  steel: 88,
  'reinforced-concrete': 105,
};

export function windDamageIndex(gust: number, criticalGust: number, height: number): number {
  if (gust <= 0 || criticalGust <= 0) return 0;
  const kz = clamp(Math.pow(Math.max(3, height) / 10, 0.11), 0.85, 1.2);
  const r = ((gust * kz) / criticalGust) ** 2;
  return 0.95 * Math.pow(clamp((r - 0.65) / 1.55, 0, 1), 1.5);
}

/** Gust that uproots a typical tree (m/s); taller trees fail earlier. */
export function treeCriticalGust(height: number, resistance: number): number {
  return 85 * Math.sqrt(resistance) * Math.pow(10 / Math.max(3, height), 0.2);
}
