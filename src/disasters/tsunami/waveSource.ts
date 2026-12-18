import { Noise2D } from '../../core/noise';
import { degToRad, sech2 } from '../../core/math';
import type { BoundaryForcing } from '../../engine/water/ShallowWaterSolver';
import type { TsunamiParams } from './params';

export interface WaveSchedule {
  forcing: BoundaryForcing;
  /** Boundary celerity √(g·h) (m/s). */
  celerity: number;
  /** Time (s) at which each crest passes the domain-boundary midpoint. */
  crestTimes: number[];
  /** Pulse time-scale (s). */
  pulseWidth: number;
}

/**
 * Offshore boundary forcing. Each wave k is a solitary-like sech² crest optionally
 * preceded by a trough (N-wave), with a direction-dependent delay along the boundary:
 *   η_in(x,t) = Σ_k A_k [ sech²((t − t_k − δ(x))/T) − r·sech²((t − t_k − δ(x) + 1.6T)/(1.2T)) ]
 * plus a small ambient swell so the ocean is never perfectly still.
 */
export function createWaveSchedule(p: TsunamiParams, gravity: number, boundaryDepth: number, domainSize: number, seed: string): WaveSchedule {
  const c = Math.sqrt(gravity * Math.max(1, boundaryDepth));
  const T = Math.max(4, p.wavelength / c / 4);
  const theta = degToRad(p.direction);
  const s = Math.sin(theta);
  const half = domainSize / 2;
  const noise = new Noise2D(`${seed}:waves`);
  const lead = p.offshoreDistance / c + 2.6 * T * (1 + p.drawback) + 6;
  const crestTimes: number[] = [];
  const amps: number[] = [];
  for (let k = 0; k < p.waveCount; k++) {
    crestTimes.push(lead + k * p.waveInterval);
    amps.push(k === 0 ? p.waveHeight : p.waveHeight * p.subsequentAmplitude);
  }
  const swellAmp = 0.12 + 0.3 * p.turbulence;

  const forcing: BoundaryForcing = (x, t) => {
    const delay = s >= 0 ? ((x + half) * s) / c : ((half - x) * -s) / c;
    // Centre the delay so the boundary midpoint keeps the nominal crest time.
    const tl = t - delay + (half * Math.abs(s)) / c;
    let eta = 0;
    for (let k = 0; k < crestTimes.length; k++) {
      const tau = (tl - crestTimes[k]) / T;
      if (tau < -12 || tau > 12) continue;
      eta += amps[k] * (sech2(tau) - p.drawback * sech2((tl - crestTimes[k] + 1.6 * T) / (1.2 * T)));
    }
    if (p.turbulence > 0) eta *= 1 + 0.25 * p.turbulence * noise.noise2(x / 90, t / 7);
    const ramp = Math.min(1, t / 20);
    eta += ramp * swellAmp * Math.sin((2 * Math.PI * t) / 11 + x * 0.004) * (0.7 + 0.3 * noise.noise2(x / 200, t / 30));
    return eta;
  };

  return { forcing, celerity: c, crestTimes, pulseWidth: T };
}
