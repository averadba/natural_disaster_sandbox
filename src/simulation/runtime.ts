import type { World } from '../engine/environment/types';
import type { SimWorld } from '../engine/environment/rasterize';
import type { SimSnapshot } from '../disasters/types';

/**
 * Mutable, non-reactive runtime state shared by the renderer. Large typed arrays live
 * here rather than in React/Zustand state so per-frame updates never trigger re-renders;
 * renderers poll `snapshotVersion` inside their frame loop.
 */
export const runtime = {
  world: null as World | null,
  simWorld: null as SimWorld | null,
  snapshot: null as SimSnapshot | null,
  snapshotVersion: 0,
  maxDepth: null as Float32Array | null,
  maxDepthVersion: 0,
  /** Damage index per building at the last snapshot (for overlay generation). */
  buildingDamage: null as Float32Array | null,
  /** Latest ash thickness per cell (m); kept between the snapshots that carry it. */
  ash: null as Float32Array | null,
  ashVersion: 0,
  /** Smoothed loss of daylight under ash, 0..1, written once per frame by the scene. */
  dim: 0,
};
