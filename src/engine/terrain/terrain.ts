import { Noise2D } from '../../core/noise';
import { lerp, smoothstep } from '../../core/math';
import type { TerrainModel, VolcanoShape } from '../environment/types';
import { createVolcanoHeight } from './volcano';

export interface CanalSpec {
  /** Centre x at the shoreline (m). */
  x0: number;
  width: number;
  /** Bed elevation (m, negative = below sea level). */
  bedElevation: number;
  /** Inland length (m). */
  length: number;
  meander: number;
}

export interface TerrainSpec {
  seed: string;
  /** Mean shoreline z position (m). */
  shoreZ: number;
  /** Amplitude of shoreline wiggle (m). */
  shoreWiggle: number;
  waterDepth: number;
  coastalSlope: number;
  hillAmplitude: number;
  /** Horizontal scale of hills (m). */
  hillScale: number;
  /** 0..1 — fraction by which hills are flattened in a "developed" band. */
  flatten: number;
  /** Distance inland (m) over which flattening applies. */
  flattenDistance: number;
  /** Width of the beach band (m). */
  beachWidth: number;
  canal?: CanalSpec | null;
  volcano?: VolcanoShape | null;
}

/**
 * Builds an analytic terrain model. Analytic terrain lets the renderer sample
 * at any resolution while the water solver rasterises the same surface onto its grid.
 */
export function createTerrain(spec: TerrainSpec): TerrainModel {
  const noise = new Noise2D(`${spec.seed}:terrain`);
  const shoreNoise = new Noise2D(`${spec.seed}:shore`);

  const volcano = spec.volcano ? createVolcanoHeight(spec.volcano, spec.seed) : null;

  const shoreline = (x: number): number =>
    spec.shoreZ + spec.shoreWiggle * shoreNoise.noise2(x / 420, 0.5) + spec.shoreWiggle * 0.35 * shoreNoise.noise2(x / 130, 3.7);

  const canalCentre = (z: number): number | null => {
    const c = spec.canal;
    if (!c) return null;
    return c.x0 + c.meander * Math.sin(z / 140);
  };

  const shoreDistance = (x: number, z: number): number => z - shoreline(x);

  const height = (x: number, z: number): number => {
    const d = shoreDistance(x, z);
    let h: number;
    if (d < 0) {
      // Continental shelf: exponential approach to the offshore depth, plus seabed ripples.
      h = -spec.waterDepth * (1 - Math.exp(d / 170)) + 0.8 * noise.noise2(x / 60, z / 60) * smoothstep(0, -80, d);
      // Smooth transition into the beach.
      h = Math.min(h, d * 0.06 + 0.2);
    } else {
      const beach = 1.6 * smoothstep(0, spec.beachWidth, d);
      const ramp = spec.coastalSlope * Math.max(0, d - spec.beachWidth * 0.5);
      const flat = lerp(1 - spec.flatten, 1, smoothstep(spec.flattenDistance * 0.7, spec.flattenDistance, d));
      const hills = spec.hillAmplitude * (0.5 + 0.5 * noise.fbm(x / spec.hillScale, z / spec.hillScale, 4)) * smoothstep(spec.beachWidth, spec.beachWidth + 260, d) * flat;
      const micro = 0.35 * noise.noise2(x / 25, z / 25) * smoothstep(spec.beachWidth, spec.beachWidth * 2, d);
      h = beach + ramp + hills + micro;
    }
    if (volcano && d > 0) h += volcano(x, z);
    const c = spec.canal;
    if (c) {
      const cx = canalCentre(z);
      if (cx !== null && d > -60 && d < c.length) {
        const dist = Math.abs(x - cx);
        const half = c.width / 2;
        const endFade = smoothstep(c.length, c.length - 60, d);
        const carve = (1 - smoothstep(half, half + 9, dist)) * endFade;
        h = lerp(h, Math.min(h, c.bedElevation), carve);
      }
    }
    return h;
  };

  return { height, shoreline, shoreDistance };
}

export function canalCentreX(canal: CanalSpec, z: number): number {
  return canal.x0 + canal.meander * Math.sin(z / 140);
}
