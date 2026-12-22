import { clamp, degToRad, smoothstep } from '../../core/math';
import { eruptionRate } from '../../engine/volcanic/ashfall';
import type { VolcanoParams } from './params';

/** Seconds of real lava flow represented by one simulated second. */
export const LAVA_TIME_SCALE = 60;
/** Column collapse feeds each pyroclastic flow for this long (s). */
export const PDC_RELEASE = 14;

export const LAHAR_START = 0.66;
export const LAHAR_LENGTH = 100; // s

/** Timing and strength of the stages of an eruption. */
export class Eruption {
  readonly params: VolcanoParams;
  readonly pdcTimes: number[];
  readonly windHeading: number;
  private readonly explosiveIntegral: number;

  constructor(params: VolcanoParams) {
    this.params = params;
    const D = params.duration;
    this.pdcTimes = Array.from({ length: params.pdcCount }, (_, i) => D * (0.4 + 0.13 * i));
    this.windHeading = degToRad(params.windHeading);
    const N = 2000;
    let sum = 0;
    for (let i = 0; i < N; i++) sum += this.explosivity((D * (i + 0.5)) / N);
    this.explosiveIntegral = (sum * D) / N;
  }

  /** Explosive strength relative to the peak, 0..1 (proportional to erupted mass). */
  explosivity(t: number): number {
    const s = t / this.params.duration;
    const climax = Math.exp(-(((s - 0.45) / 0.14) ** 2));
    return smoothstep(0.04, 0.12, s) * (0.35 + 0.65 * climax) * smoothstep(0.86, 0.7, s);
  }

  /** Column height (km); height grows with the 0.241 power of the mass rate. */
  columnHeight(t: number): number {
    const e = this.explosivity(t);
    return e > 0 ? this.params.plumeHeight * Math.pow(e, 0.241) : 0;
  }

  /** Erupted magma flux (m³/s, dense-rock equivalent). */
  magmaFlux(t: number): number {
    return eruptionRate(this.columnHeight(t));
  }

  /** Share of the total ash falling per second. */
  ashRate(t: number): number {
    return this.explosivity(t) / this.explosiveIntegral;
  }

  /** Lava output (m³/s, real rate). */
  effusion(t: number): number {
    const s = t / this.params.duration;
    return this.params.effusionRate * smoothstep(0.06, 0.14, s) * smoothstep(0.86, 0.72, s);
  }

  /** Share of one pyroclastic flow's volume released per second. */
  pdcRate(t: number): number {
    return this.pdcTimes.some((t0) => t >= t0 && t < t0 + PDC_RELEASE) ? 1 / PDC_RELEASE : 0;
  }

  /** Share of the mudflow released per second. */
  laharRate(t: number): number {
    const s = (t - this.laharStart) / LAHAR_LENGTH;
    return this.params.laharVolume > 0 && s > 0 && s < 1 ? (6 * s * (1 - s)) / LAHAR_LENGTH : 0;
  }

  get laharStart(): number {
    return LAHAR_START * this.params.duration;
  }

  /** Rain intensity 0..1; it soaks the ash and triggers the mudflow. */
  rain(t: number): number {
    if (this.params.laharVolume <= 0) return 0;
    return smoothstep(-60, -10, t - this.laharStart) * smoothstep(LAHAR_LENGTH + 50, LAHAR_LENGTH, t - this.laharStart);
  }

  /** How strongly ash blots out daylight over the town, 0..1. */
  darkness(t: number, townShare: number): number {
    const amount = this.params.ashThickness * this.explosivity(t) * townShare;
    return clamp(1 - Math.exp(-amount / 14), 0, 1);
  }
}
