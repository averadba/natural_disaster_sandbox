import { GRAVITY, WATER_DENSITY } from '../../core/units';
import { clamp } from '../../core/math';
import { Rng } from '../../core/rng';
import type { StormMetrics } from '../../engine/analytics/metrics';
import { DAMAGE_THRESHOLDS } from '../../engine/damage/damageModel';
import { CRITICAL_GUST, treeCriticalGust, windDamageIndex } from '../../engine/damage/windDamage';
import { MATERIALS, type EnvironmentConfig } from '../../engine/environment/types';
import type { SimWorld } from '../../engine/environment/rasterize';
import { CoastalSimulation } from '../shared/CoastalSimulation';
import type { SimEvent, SimulationOptions, TimelineMarker, WeatherState } from '../types';
import type { HurricaneParams } from './params';
import { Storm, type StormState } from './storm';

const AIR_DENSITY = 1.15;
const DOWNPOUR = 60; // mm/h that counts as full rain intensity for visuals

interface Phase extends TimelineMarker {
  tone: 'info' | 'warn' | 'danger';
}

function stormPhases(storm: Storm): Phase[] {
  const { trackOffset, stormRadius } = storm.params;
  const x = Math.abs(trackOffset) / stormRadius;
  if (x < 0.6) {
    const wall = Math.sqrt(1 - x * x);
    return [
      { time: storm.timeAt(-wall), label: 'Eyewall arrives: peak winds', tone: 'danger' },
      { time: storm.closestTime, label: 'Eye overhead: winds drop', tone: 'info' },
      { time: storm.timeAt(wall), label: 'Second eyewall: winds return from the other side', tone: 'danger' },
    ];
  }
  return [
    { time: storm.timeAt(-2.5), label: 'Outer rain bands arrive', tone: 'info' },
    { time: storm.closestTime, label: trackOffset > 0 ? 'Closest approach: peak onshore winds' : 'Closest approach: peak offshore winds', tone: 'danger' },
  ];
}

/** Hurricane landfall: surge, storm waves, rain and wind acting on the shared coastal engine. */
export class HurricaneSimulation extends CoastalSimulation {
  readonly params: HurricaneParams;
  readonly storm: Storm;
  /** Damage index attributable to wind per building. */
  readonly windDamage: Float32Array;
  private readonly phases: Phase[];
  private readonly rainCells: Int32Array;
  private readonly criticalGust: Float32Array;
  private readonly treeGust: Float32Array;
  private state: StormState;
  private nextPhase = 0;
  private peakGust = 0;
  private peakSeaLevel = 0;
  private damagedGust = 0;
  private rainTotal = 0;

  constructor(world: SimWorld, params: HurricaneParams, env: EnvironmentConfig, options: SimulationOptions) {
    const storm = new Storm(params);
    super(world, env, options, {
      gravity: GRAVITY,
      duration: params.duration,
      designRise: params.surgeHeight + Math.max(0, params.tideLevel) + 1.5 * params.waveHeight + 5,
      frontThreshold: 0.6,
      createForcing: (depth) => storm.createWaveForcing(GRAVITY, depth, env.seed),
    });
    this.params = params;
    this.storm = storm;
    this.state = storm.at(0);
    this.phases = stormPhases(storm);

    const cells: number[] = [];
    for (let k = 0; k < world.land.length; k++) if (world.land[k] && world.block[k] < 0.95) cells.push(k);
    this.rainCells = Int32Array.from(cells);

    // Individual structures and trees vary around the typical strength for their kind.
    const rng = new Rng(`${env.seed}:wind`);
    const quality = Math.sqrt(env.buildingResistance * env.durability);
    this.windDamage = new Float32Array(world.buildings.length);
    this.criticalGust = Float32Array.from(world.buildings, (b) => CRITICAL_GUST[MATERIALS[b.materialIndex] ?? 'masonry'] * quality * (0.88 + 0.24 * rng.next()));
    this.treeGust = Float32Array.from(world.trees, (t) => treeCriticalGust(t.height, env.treeResistance) * (0.6 + 0.9 * rng.next()));
  }

  get markers(): TimelineMarker[] {
    return this.phases.map(({ time, label }) => ({ time, label }));
  }

  protected emitEvents(t: number, out: SimEvent[]): void {
    while (this.nextPhase < this.phases.length && t >= this.phases[this.nextPhase].time) {
      const { label, tone } = this.phases[this.nextPhase++];
      out.push({ type: 'phase', label, tone, time: t });
    }
  }

  protected override beforeStep(dt: number): void {
    const s = this.storm.at(this.solver.time);
    this.state = s;
    this.peakGust = Math.max(this.peakGust, s.gust);
    this.peakSeaLevel = Math.max(this.peakSeaLevel, s.seaLevel);

    const solver = this.solver;
    solver.seaLevel = s.seaLevel;
    const drag = Math.min(0.0026, (0.75 + 0.067 * s.windSpeed) * 1e-3);
    const stress = (AIR_DENSITY / WATER_DENSITY) * drag * s.windSpeed;
    solver.windStressX = stress * s.windX;
    solver.windStressZ = stress * s.windZ;

    // Rain falls over the represented hours, so its depth is scaled by the time compression.
    const depth = (s.rainRate / 1000 / 3600) * this.storm.timeCompression * dt;
    this.rainTotal += depth * 1000;
    const runoff = depth * this.params.runoff;
    if (runoff > 0) {
      const cells = this.rainCells;
      for (let i = 0; i < cells.length; i++) solver.h[cells[i]] += runoff;
    }
  }

  protected override applyExtraDamage(): void {
    // Wind damage depends on the strongest gust so far, so only new peaks matter.
    if (this.peakGust <= this.damagedGust) return;
    this.damagedGust = this.peakGust;
    const buildings = this.world.buildings;
    for (let b = 0; b < buildings.length; b++) {
      const d = windDamageIndex(this.peakGust, this.criticalGust[b], buildings[b].height);
      const increase = d - this.windDamage[b];
      if (increase <= 0) continue;
      this.windDamage[b] = d;
      this.buildingDamage[b] = Math.min(1, this.buildingDamage[b] + increase);
      this.onDamageChanged(b);
    }
    for (let t = 0; t < this.treeGust.length; t++) {
      if (this.treeState[t] >= 2) continue;
      const ratio = this.peakGust / this.treeGust[t];
      // Blown-down trees lie where they fell until the water is strong enough to carry them.
      if (ratio >= 1) this.treeState[t] = 3;
      else if (ratio > 0.8) this.treeState[t] = 1;
    }
  }

  protected override seaReachLevel(): number {
    return Math.max(0.5, this.peakSeaLevel) + 1.5 * this.params.waveHeight;
  }

  protected override stormMetrics(): StormMetrics {
    let damaged = 0;
    for (let b = 0; b < this.windDamage.length; b++) if (this.windDamage[b] >= DAMAGE_THRESHOLDS[0]) damaged++;
    const s = this.state;
    return {
      windSpeed: s.windSpeed,
      gust: s.gust,
      peakGust: this.peakGust,
      onshoreWind: s.windZ,
      seaLevel: s.seaLevel,
      peakSeaLevel: this.peakSeaLevel,
      rainRate: s.rainRate,
      rainTotal: this.rainTotal,
      eyeDistance: s.eyeDistance,
      buildingsWindDamaged: damaged,
    };
  }

  protected override weather(): WeatherState {
    const s = this.state;
    return { windX: s.windX, windZ: s.windZ, gust: s.gust, rain: clamp(s.rainRate / DOWNPOUR, 0, 1), seaLevel: s.seaLevel };
  }
}
