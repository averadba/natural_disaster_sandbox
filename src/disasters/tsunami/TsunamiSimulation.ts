import { GRAVITY } from '../../core/units';
import type { EnvironmentConfig } from '../../engine/environment/types';
import type { SimWorld } from '../../engine/environment/rasterize';
import { CoastalSimulation } from '../shared/CoastalSimulation';
import type { SimEvent, SimulationOptions, TimelineMarker } from '../types';
import type { TsunamiParams } from './params';
import { createWaveSchedule, type WaveSchedule } from './waveSource';

/** Tsunami: a train of long waves entering through the offshore boundary. */
export class TsunamiSimulation extends CoastalSimulation {
  readonly params: TsunamiParams;
  readonly schedule: WaveSchedule;
  private nextWave = 0;

  constructor(world: SimWorld, params: TsunamiParams, env: EnvironmentConfig, options: SimulationOptions) {
    const gravity = GRAVITY * params.speedFactor * params.speedFactor;
    let schedule: WaveSchedule | null = null;
    super(world, env, options, {
      gravity,
      duration: params.duration,
      designRise: 2.5 * params.waveHeight + 4,
      frontThreshold: Math.max(0.6, 0.3 * params.waveHeight),
      createForcing: (depth) => {
        schedule = createWaveSchedule(params, gravity, depth, world.grid.size, env.seed);
        return schedule.forcing;
      },
    });
    this.params = params;
    this.schedule = schedule as unknown as WaveSchedule;
  }

  get markers(): TimelineMarker[] {
    return this.schedule.crestTimes.map((time, i) => ({ time, label: `Wave ${i + 1} enters the domain` }));
  }

  protected emitEvents(t: number, out: SimEvent[]): void {
    const crests = this.schedule.crestTimes;
    while (this.nextWave < crests.length && t >= crests[this.nextWave]) {
      out.push({ type: 'wave', index: this.nextWave, time: t });
      this.nextWave++;
    }
  }
}
