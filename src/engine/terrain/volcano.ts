import { clamp, smoothstep } from '../../core/math';
import { Noise2D } from '../../core/noise';
import { Rng } from '../../core/rng';
import type { EnvironmentConfig, VolcanoShape } from '../environment/types';

const CENTRE_Z = 480;
const RADIUS = 430;
const CRATER_RADIUS = 42;
const CRATER_DEPTH = 14;

/** Volcano inland of the town, or null when the environment has none. */
export function volcanoShape(config: EnvironmentConfig): VolcanoShape | null {
  if (!(config.volcanoHeight > 0)) return null;
  const rng = new Rng(`${config.seed}:volcano`);
  return {
    x: Math.round(rng.range(-90, 90)),
    z: CENTRE_Z,
    height: config.volcanoHeight,
    radius: RADIUS,
    craterRadius: CRATER_RADIUS,
    // Headings are measured from the seaward direction (−z), positive towards +x.
    breachHeading: rng.range(-0.45, 0.45),
  };
}

/** Fraction of the cone radius at which (x, z) lies: 0 at the summit axis, ≥ 1 off the cone. */
export function coneFraction(v: VolcanoShape, x: number, z: number): number {
  return Math.hypot(x - v.x, z - v.z) / v.radius;
}

/** Angle (rad) between the direction from the vent to (x, z) and a heading. */
export function headingOffset(v: VolcanoShape, x: number, z: number, heading: number): number {
  const a = Math.atan2(x - v.x, -(z - v.z)) - heading;
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Ground further in than this is too steep to build on. */
export const BUILDABLE_CONE_FRACTION = 0.86;

/**
 * Returns the height added by a stratovolcano: concave flanks steepening towards the summit,
 * erosion gullies that channel flows, and a crater whose rim is breached on the seaward side.
 */
export function createVolcanoHeight(v: VolcanoShape, seed: string): (x: number, z: number) => number {
  const noise = new Noise2D(`${seed}:volcano-gullies`);
  const flank = (s: number) => v.height * Math.pow(Math.max(0, 1 - s), 1.5);
  const rimHeight = flank(v.craterRadius / v.radius);
  return (x, z) => {
    const s = coneFraction(v, x, z);
    if (s >= 1) return 0;
    const r = s * v.radius;
    const angle = Math.atan2(x - v.x, z - v.z);
    // Sampling noise on a circle keeps the gullies continuous all the way around.
    const gully = noise.noise2(Math.cos(angle) * 3.1 + 20, Math.sin(angle) * 3.1 + 20) + 0.5 * noise.noise2(Math.cos(angle) * 7 + 50, Math.sin(angle) * 7 + 50);
    const relief = 0.07 * v.height * gully * smoothstep(0.1, 0.35, s) * smoothstep(1, 0.6, s);
    let h = flank(s) + relief;
    if (r < v.craterRadius) {
      const bowl = smoothstep(1, 0.35, r / v.craterRadius);
      h = rimHeight - CRATER_DEPTH * bowl;
    }
    // Notch in the rim: lava overflows here first.
    const off = Math.abs(headingOffset(v, x, z, v.breachHeading));
    const notch = smoothstep(0.55, 0.2, off) * smoothstep(0.25, 0.8, r / v.craterRadius) * smoothstep(2.6, 1.3, r / v.craterRadius);
    h -= notch * clamp(CRATER_DEPTH * 0.75, 0, h);
    return h;
  };
}
