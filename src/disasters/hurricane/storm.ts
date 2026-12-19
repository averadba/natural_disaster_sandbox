import { clamp, degToRad, lerp } from '../../core/math';
import { Rng } from '../../core/rng';
import type { BoundaryForcing } from '../../engine/water/ShallowWaterSolver';
import type { HurricaneParams } from './params';

/** The run covers the storm from START radii before to END radii after its closest approach. */
const START = 6;
const END = 4;
const HOLLAND_B = 1.5;
const INFLOW = degToRad(20);
const AIR_DENSITY = 1.15;
const RAMP = 25; // s
export const GUST_FACTOR = 1.3;

const CATEGORIES: [number, string][] = [
  [70, 'Category 5'],
  [58, 'Category 4'],
  [50, 'Category 3'],
  [43, 'Category 2'],
  [33, 'Category 1'],
  [18, 'Tropical storm'],
];

/** Saffir–Simpson category for a sustained wind in m/s. */
export function stormCategory(wind: number): string {
  return CATEGORIES.find(([v]) => wind >= v)?.[1] ?? 'Below storm strength';
}

/**
 * Surge at this coast relative to the worst-hit point, by track offset in storm radii.
 * Heuristic shape: largest at the right-hand eyewall, partial under the eye, negative
 * (water pushed offshore) on the left.
 */
const SURGE_PROFILE: [number, number][] = [[-5, 0], [-2, -0.25], [-1, -0.35], [-0.5, 0.1], [0, 0.6], [0.5, 0.9], [1, 1], [2, 0.7], [5, 0.2]];

export function surgeShare(offsetRadii: number): number {
  const p = SURGE_PROFILE;
  if (offsetRadii <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    if (offsetRadii <= p[i][0]) return lerp(p[i - 1][1], p[i][1], (offsetRadii - p[i - 1][0]) / (p[i][0] - p[i - 1][0]));
  }
  return p[p.length - 1][1];
}

export interface StormState {
  windX: number;
  /** Onshore (+z) component (m/s). */
  windZ: number;
  windSpeed: number;
  gust: number;
  /** Surge + pressure rise + tide (m). */
  seaLevel: number;
  /** Offshore significant wave height (m). */
  waveHeight: number;
  /** mm/h */
  rainRate: number;
  /** km */
  eyeDistance: number;
}

/**
 * Parametric hurricane moving straight inland past the domain. The domain (1.6 km) is tiny
 * compared with the storm (tens of km), so conditions are uniform in space and vary in time.
 * Winds follow a Holland (1980) profile with counter-clockwise rotation, 20° inflow and
 * forward-motion asymmetry.
 */
export class Storm {
  readonly params: HurricaneParams;
  /** Real seconds represented by one simulated second. */
  readonly timeCompression: number;
  /** Real hours represented by the whole run. */
  readonly representedHours: number;
  /** Pressure drop at the eye (Pa). */
  readonly pressureDeficit: number;
  /** Simulated time of the closest approach (s). */
  readonly closestTime: number;
  private readonly symmetricWind: number;
  private readonly surgeHere: number;

  constructor(params: HurricaneParams) {
    this.params = params;
    const realSeconds = ((START + END) * params.stormRadius * 1000) / params.forwardSpeed;
    this.timeCompression = realSeconds / params.duration;
    this.representedHours = realSeconds / 3600;
    this.closestTime = this.timeAt(0);
    this.symmetricWind = params.maxWind - 0.5 * params.forwardSpeed;
    this.pressureDeficit = (AIR_DENSITY * Math.E * params.maxWind ** 2) / HOLLAND_B;
    this.surgeHere = params.surgeHeight * surgeShare(params.trackOffset / params.stormRadius);
  }

  /** Simulated time when the storm is `radii` storm radii past its closest approach. */
  timeAt(radii: number): number {
    return (this.params.duration * (radii + START)) / (START + END);
  }

  private profile(r: number): number {
    if (r < 0.01) return 0;
    const a = Math.pow(1 / r, HOLLAND_B);
    return Math.sqrt(a * Math.exp(1 - a));
  }

  at(t: number): StormState {
    const p = this.params;
    const ramp = clamp(t / RAMP, 0, 1);
    const along = (t / p.duration) * (START + END) - START;
    // Position of the coast relative to the eye, in storm radii. Facing inland (+z), the
    // right-hand side of the track is −x.
    const rx = -p.trackOffset / p.stormRadius;
    const rz = -along;
    const r = Math.hypot(rx, rz);
    const shape = this.profile(r);
    const v = this.symmetricWind * shape * ramp;
    const ux = r > 0 ? rx / r : 0;
    const uz = r > 0 ? rz / r : 0;
    const ct = Math.cos(INFLOW);
    const st = Math.sin(INFLOW);
    // Counter-clockwise tangential direction is ŷ × r̂ = (uz, −ux); inflow points to the eye.
    const windX = v * (uz * ct - ux * st);
    const windZ = v * (-ux * ct - uz * st) + 0.5 * p.forwardSpeed * shape * ramp;
    const windSpeed = Math.hypot(windX, windZ);

    const lag = along - 0.15;
    const pulse = Math.exp(-((lag / (lag < 0 ? 2.2 : 1.4)) ** 2));
    const pressureRise = r < 0.01 ? this.pressureDeficit / 1e4 : (this.pressureDeficit / 1e4) * (1 - Math.exp(-Math.pow(1 / r, HOLLAND_B)));
    const seaLevel = ramp * (this.surgeHere * pulse + pressureRise + p.tideLevel);

    // Waves keep running inside the eye, so they follow the wind at or beyond the eyewall.
    const onshore = windSpeed > 1 ? windZ / windSpeed : 0;
    const exposure = p.trackOffset < 0 ? 0.4 + 0.3 * (1 + Math.min(0, onshore)) : 0.7 + 0.3 * Math.max(0, onshore);
    const waveHeight = p.waveHeight * this.profile(Math.max(1, r)) * exposure * ramp;

    const rainShape = r < 1 ? 0.15 + 0.85 * r * r : Math.exp(-(r - 1) / 1.5);
    const bands = 0.8 + 0.2 * Math.cos((r - 1) * 5);
    return { windX, windZ, windSpeed, gust: windSpeed * GUST_FACTOR, seaLevel, waveHeight, rainRate: p.rainRate * rainShape * bands * ramp, eyeDistance: r * p.stormRadius };
  }

  /** Irregular storm waves: four components around the peak period with Σa²/2 = Hs²/16. */
  createWaveForcing(gravity: number, depth: number, seed: string): BoundaryForcing {
    const rng = new Rng(`${seed}:storm-waves`);
    const c = Math.sqrt(gravity * Math.max(1, depth));
    const comps = [[0.82, 0.45], [1, 0.7], [1.18, 0.45], [1.4, 0.32]].map(([period, weight], i) => {
      const omega = (2 * Math.PI) / (this.params.wavePeriod * period);
      return { omega, weight, kx: (omega / c) * Math.sin(degToRad([14, -6, 8, -12][i])), phase: rng.next() * Math.PI * 2 };
    });
    const norm = Math.sqrt(comps.reduce((a, w) => a + w.weight ** 2, 0)) * 2 * Math.SQRT2;
    let cachedT = NaN;
    let height = 0;
    return (x, t) => {
      if (t !== cachedT) {
        cachedT = t;
        height = this.at(t).waveHeight;
      }
      let eta = 0;
      for (const w of comps) eta += w.weight * Math.sin(w.omega * t - w.kx * x + w.phase);
      return (height * eta) / norm;
    };
  }
}
