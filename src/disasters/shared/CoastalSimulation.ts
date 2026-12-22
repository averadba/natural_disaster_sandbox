import { WET_THRESHOLD } from '../../core/units';
import type { EnvironmentConfig } from '../../engine/environment/types';
import type { SimWorld } from '../../engine/environment/rasterize';
import { ShallowWaterSolver, initialStillWater, type BoundaryForcing } from '../../engine/water/ShallowWaterSolver';
import { advanceDamage, damageState, DamageState, hydroIntensity, VEHICLE_CAPACITY } from '../../engine/damage/damageModel';
import { computeMetrics, toSeriesPoint, type SeriesPoint, type SimMetrics, type StormMetrics, type VolcanoMetrics } from '../../engine/analytics/metrics';
import { FloatingObjects, FloatKind, FLOATING_STRIDE, type FlowSampler } from '../../engine/debris/floatingObjects';
import type { DisasterSimulation, SimEvent, SimSnapshot, SimulationOptions, TimelineMarker, VolcanoState, WeatherState } from '../types';

const DAMAGE_INTERVAL = 0.25; // s
const METRICS_INTERVAL = 1.0; // s
const MAX_STEPS_PER_ADVANCE = 4000;

/** Obstruction left by a building after collapse (rubble drag instead of a solid wall). */
const RUBBLE_BLOCK = [1, 1, 1, 1, 0.55, 0.3];

export interface CoastalConfig {
  gravity: number;
  /** Simulated time at which the run completes (s). */
  duration: number;
  /** Highest expected water level above still water (m); sizes the stable time step. */
  designRise: number;
  /** Water-surface level that counts as the advancing front (m). */
  frontThreshold: number;
  /** Builds the offshore wave forcing once the boundary depth is known. */
  createForcing(boundaryDepth: number): BoundaryForcing;
}

/**
 * Shared engine for coastal disasters: shallow-water flow over terrain, structural damage,
 * debris and analytics. Disaster modules supply the boundary forcing and hook into
 * `beforeStep` / `applyExtraDamage` for additional physics (wind, rain, surge).
 */
export abstract class CoastalSimulation implements DisasterSimulation {
  readonly world: SimWorld;
  readonly solver: ShallowWaterSolver;
  readonly dt: number;
  readonly gravity: number;
  private readonly config: CoastalConfig;
  private readonly forcing: BoundaryForcing;
  readonly buildingDamage: Float32Array;
  readonly buildingWet: Uint8Array;
  readonly treeState: Uint8Array;
  readonly vehicleState: Uint8Array;
  readonly floating: FloatingObjects;
  private readonly u: Float32Array;
  private readonly v: Float32Array;
  private readonly speed: Float32Array;
  protected readonly block: Float32Array;
  private readonly lastState: Uint8Array;
  private readonly debrisDensity: number;
  private accumulator = 0;
  private damageTimer = 0;
  private metricsTimer = 0;
  private velocityDirty = true;
  private stepCount = 0;
  private landfall = false;
  private completed = false;
  private events: SimEvent[] = [];
  private pendingSeries: SeriesPoint[] = [];
  private latestMetrics: SimMetrics | null = null;
  private metricsFresh = false;
  private computeMs = 0;
  private readonly sampler: FlowSampler;
  private readonly tmpVel = { u: 0, v: 0 };

  constructor(world: SimWorld, env: EnvironmentConfig, options: SimulationOptions, config: CoastalConfig) {
    this.world = world;
    this.config = config;
    this.debrisDensity = env.debrisDensity;
    const { n, dx, size } = world.grid;
    this.gravity = config.gravity;
    this.block = new Float32Array(world.block);
    const bed = new Float32Array(world.bed);
    const h0 = initialStillWater(n, bed, this.block);
    this.solver = new ShallowWaterSolver({ n, dx, gravity: this.gravity }, bed, world.manning, this.block, h0);

    let depthSum = 0;
    let depthCount = 0;
    for (let i = 0; i < n; i++) {
      if (h0[i] > 0) {
        depthSum += h0[i];
        depthCount++;
      }
    }
    const boundaryDepth = depthCount > 0 ? depthSum / depthCount : env.waterDepth;
    this.forcing = config.createForcing(boundaryDepth);
    // Fixed time step from the CFL condition for the deepest water we expect.
    const designDepth = boundaryDepth + config.designRise;
    this.dt = Math.min(0.5, ShallowWaterSolver.stableTimeStep(dx, designDepth, this.gravity, 20, 0.6));

    this.buildingDamage = new Float32Array(world.buildings.length);
    this.buildingWet = new Uint8Array(world.buildings.length);
    this.lastState = new Uint8Array(world.buildings.length);
    this.treeState = new Uint8Array(world.trees.length);
    this.vehicleState = new Uint8Array(world.vehicles.length);
    this.floating = new FloatingObjects(options.debrisLimit);
    this.u = new Float32Array(n * n);
    this.v = new Float32Array(n * n);
    this.speed = new Float32Array(n * n);

    const half = size / 2;
    const cellAt = (x: number, z: number) => {
      const i = Math.min(n - 1, Math.max(0, Math.floor((x + half) / dx)));
      const j = Math.min(n - 1, Math.max(0, Math.floor((z + half) / dx)));
      return j * n + i;
    };
    const solver = this.solver;
    this.sampler = {
      half,
      depth: (x, z) => solver.h[cellAt(x, z)],
      eta: (x, z) => {
        const k = cellAt(x, z);
        return solver.bed[k] + solver.h[k];
      },
      bed: (x, z) => solver.bed[cellAt(x, z)],
      velocity: (x, z, out) => {
        // Bilinear interpolation of cell-centred velocity.
        const fx = (x + half) / dx - 0.5;
        const fz = (z + half) / dx - 0.5;
        const i0 = Math.max(0, Math.min(n - 2, Math.floor(fx)));
        const j0 = Math.max(0, Math.min(n - 2, Math.floor(fz)));
        const tx = Math.max(0, Math.min(1, fx - i0));
        const tz = Math.max(0, Math.min(1, fz - j0));
        const k00 = j0 * n + i0;
        const k10 = k00 + 1;
        const k01 = k00 + n;
        const k11 = k01 + 1;
        const uu = this.u;
        const vv = this.v;
        out.u = (uu[k00] * (1 - tx) + uu[k10] * tx) * (1 - tz) + (uu[k01] * (1 - tx) + uu[k11] * tx) * tz;
        out.v = (vv[k00] * (1 - tx) + vv[k10] * tx) * (1 - tz) + (vv[k01] * (1 - tx) + vv[k11] * tx) * tz;
      },
      obstacle: (x, z) => {
        const k = cellAt(x, z);
        return this.block[k] >= 0.95 ? world.cellBuilding[k] : -1;
      },
    };
  }

  get time(): number {
    return this.solver.time;
  }

  get isCompleted(): boolean {
    return this.completed;
  }

  advance(seconds: number): void {
    const t0 = performance.now();
    this.accumulator += Math.max(0, seconds);
    let steps = 0;
    while (this.accumulator >= this.dt && steps < MAX_STEPS_PER_ADVANCE) {
      this.stepOnce();
      this.accumulator -= this.dt;
      steps++;
    }
    if (steps >= MAX_STEPS_PER_ADVANCE) this.accumulator = 0;
    this.computeMs = performance.now() - t0;
  }

  /** Labelled instants shown on the timeline. */
  abstract get markers(): TimelineMarker[];

  /** Appends disaster-specific events that became due at time t. */
  protected abstract emitEvents(t: number, out: SimEvent[]): void;

  /** Applies forcing other than boundary waves (surge, rain, wind stress) before each step. */
  protected beforeStep(_dt: number): void {}

  /** Applies damage other than water loads; runs on the damage interval. */
  protected applyExtraDamage(): void {}

  /** Highest level the sea can reach, or null when all flooding comes from the sea. */
  protected seaReachLevel(): number | null {
    return null;
  }

  protected stormMetrics(): StormMetrics | null {
    return null;
  }

  protected volcanoMetrics(): VolcanoMetrics | null {
    return null;
  }

  protected weather(): WeatherState | null {
    return null;
  }

  /** Eruption state for the renderer; slow-changing grids are only needed when `fresh`. */
  protected volcanoState(_fresh: boolean): VolcanoState | null {
    return null;
  }

  /** Density of the flowing water relative to clear water; scales its loads. */
  protected fluidDensity(): number {
    return 1;
  }

  private stepOnce(): void {
    const dt = this.dt;
    this.beforeStep(dt);
    this.solver.step(dt, this.forcing);
    this.stepCount++;
    this.velocityDirty = true;
    const t = this.solver.time;

    this.emitEvents(t, this.events);

    this.damageTimer += dt;
    if (this.damageTimer >= DAMAGE_INTERVAL) {
      this.updateVelocity();
      this.updateDamage(this.damageTimer);
      this.applyExtraDamage();
      this.damageTimer = 0;
    }
    if (this.floating.count > 0) {
      this.updateVelocity();
      this.floating.update(dt, this.sampler, (b, kind, speed, size) => this.onImpact(b, kind, speed, size));
    }
    this.metricsTimer += dt;
    if (this.metricsTimer >= METRICS_INTERVAL) {
      this.metricsTimer = 0;
      this.refreshMetrics();
    }
    if (!this.completed && t >= this.config.duration) {
      this.completed = true;
      this.refreshMetrics();
      this.events.push({ type: 'completed', time: t });
    }
  }

  private updateVelocity(): void {
    if (!this.velocityDirty) return;
    const { n } = this.world.grid;
    const tmp = this.tmpVel;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        this.solver.velocity(i, j, tmp);
        this.u[k] = tmp.u;
        this.v[k] = tmp.v;
        this.speed[k] = Math.hypot(tmp.u, tmp.v);
      }
    }
    this.velocityDirty = false;
  }

  private updateDamage(dt: number): void {
    // Excess depth above the initial still-water level, so objects beside the canal or
    // shore do not react to water that was already there at rest.
    const h = this.excessDepth();
    const sp = this.speed;
    const world = this.world;
    const density = this.fluidDensity();
    for (let b = 0; b < world.buildings.length; b++) {
      const bd = world.buildings[b];
      if (this.buildingDamage[b] >= 1) continue;
      let hmax = 0;
      let vmax = 0;
      const samples = bd.samples;
      for (let s = 0; s < samples.length; s++) {
        const k = samples[s];
        if (h[k] > hmax) hmax = h[k];
        if (h[k] > WET_THRESHOLD && sp[k] > vmax) vmax = sp[k];
      }
      if (hmax > WET_THRESHOLD) this.buildingWet[b] = 1;
      if (hmax <= 0.05) continue;
      const I = density * hydroIntensity(hmax, vmax);
      this.buildingDamage[b] = advanceDamage(this.buildingDamage[b], I, bd.capacity, dt);
      this.onDamageChanged(b);
    }

    const trees = world.trees;
    for (let t = 0; t < trees.length; t++) {
      if (this.treeState[t] === 2) continue;
      const tr = trees[t];
      const hk = h[tr.cell];
      if (hk > 0.3 && this.treeState[t] === 0) this.treeState[t] = 1;
      if (hk > 0.3 && density * hydroIntensity(hk, sp[tr.cell]) > tr.capacity) {
        this.treeState[t] = 2;
        this.floating.add(FloatKind.Tree, tr.id, tr.x, tr.z, this.solver.bed[tr.cell] + this.solver.h[tr.cell], tr.height, Math.atan2(this.u[tr.cell], this.v[tr.cell]));
      }
    }

    const vehicles = world.vehicles;
    for (let i = 0; i < vehicles.length; i++) {
      if (this.vehicleState[i]) continue;
      const ve = vehicles[i];
      const hk = h[ve.cell];
      if (hk > 0.45 && density * hydroIntensity(hk, sp[ve.cell]) > VEHICLE_CAPACITY) {
        this.vehicleState[i] = 1;
        this.floating.add(FloatKind.Vehicle, ve.id, ve.x, ve.z, this.solver.bed[ve.cell] + this.solver.h[ve.cell] * 0.5, 1, ve.yaw, this.u[ve.cell] * 0.5, this.v[ve.cell] * 0.5);
      }
    }
  }

  private excess: Float32Array = new Float32Array(0);
  private excessDepth(): Float32Array {
    const h = this.solver.h;
    const rest = this.solver.restDepth;
    let ex = this.excess;
    if (ex.length !== h.length) {
      ex = new Float32Array(h.length);
      this.excess = ex;
    }
    for (let k = 0; k < h.length; k++) {
      const v = h[k] - rest[k];
      ex[k] = v > 0 ? v : 0;
    }
    return ex;
  }

  protected onDamageChanged(b: number): void {
    const state = damageState(this.buildingDamage[b]);
    const prev = this.lastState[b] as DamageState;
    if (state === prev) return;
    this.lastState[b] = state;
    const bd = this.world.buildings[b];
    // Shed fragments when crossing into severe damage or worse.
    if (state >= DamageState.Severe) {
      const steps = state - Math.max(prev, DamageState.Moderate);
      const perStep = Math.round((1 + 5 * this.debrisDensity) * Math.min(4, Math.sqrt(bd.area) / 8));
      const count = steps * perStep;
      const k0 = bd.samples.length > 0 ? bd.samples[0] : bd.cells[0];
      const baseY = this.solver.bed[k0] + this.solver.h[k0];
      for (let c = 0; c < count; c++) {
        const a = (c / Math.max(1, count)) * Math.PI * 2 + b;
        const r = Math.sqrt(bd.area) * 0.55;
        const size = 1 + ((b * 7 + c * 13) % 10) / 3.5;
        this.floating.add(FloatKind.Fragment, bd.materialIndex, bd.x + Math.cos(a) * r, bd.z + Math.sin(a) * r, baseY, size, a);
      }
    }
    if (bd.solid && state >= DamageState.PartialCollapse) {
      const rubble = RUBBLE_BLOCK[state];
      for (let c = 0; c < bd.cells.length; c++) this.block[bd.cells[c]] = Math.min(this.block[bd.cells[c]], rubble);
    }
    if (state === DamageState.Destroyed && prev < DamageState.Destroyed) {
      this.events.push({ type: 'collapse', buildingId: bd.id, time: this.solver.time, x: bd.x, z: bd.z });
    }
  }

  private onImpact(b: number, kind: FloatKind, speed: number, size: number): void {
    if (b < 0 || b >= this.buildingDamage.length) return;
    const mass = kind === FloatKind.Container ? 3 : kind === FloatKind.Vehicle ? 1 : kind === FloatKind.Tree ? 0.8 : size / 3;
    const bd = this.world.buildings[b];
    this.buildingDamage[b] = Math.min(1, this.buildingDamage[b] + (0.02 * mass * speed * speed) / bd.capacity);
    this.onDamageChanged(b);
  }

  private refreshMetrics(): void {
    this.updateVelocity();
    const w = this.world;
    const m = computeMetrics({
      time: this.solver.time,
      n: w.grid.n,
      dx: w.grid.dx,
      bed: this.solver.bed,
      h: this.solver.h,
      speed: this.speed,
      land: w.land,
      block: this.block,
      shoreDist: w.shoreDist,
      zone: w.zone,
      buildings: w.buildings,
      buildingDamage: this.buildingDamage,
      buildingWet: this.buildingWet,
      treeState: this.treeState,
      vehicleState: this.vehicleState,
      debrisGenerated: this.floating.generated,
      debrisActive: this.floating.count,
      frontThreshold: this.config.frontThreshold,
      previous: this.latestMetrics,
      seaReachLevel: this.seaReachLevel(),
      storm: this.stormMetrics(),
      volcano: this.volcanoMetrics(),
    });
    if (!this.landfall && m.floodedArea > 4 * w.grid.dx * w.grid.dx && m.maxInland > 20) {
      this.landfall = true;
      this.events.push({ type: 'landfall', time: m.time });
    }
    this.latestMetrics = m;
    this.metricsFresh = true;
    this.pendingSeries.push(toSeriesPoint(m));
  }

  /** Current metrics (computes them if none exist yet). */
  metrics(): SimMetrics {
    if (!this.latestMetrics) this.refreshMetrics();
    return this.latestMetrics as SimMetrics;
  }

  snapshot(): SimSnapshot {
    this.updateVelocity();
    const { n } = this.world.grid;
    const field = new Float32Array(n * n * 4);
    const h = this.solver.h;
    const bed = this.solver.bed;
    for (let k = 0; k < n * n; k++) {
      const o = k * 4;
      field[o] = bed[k] + h[k];
      field[o + 1] = h[k];
      field[o + 2] = this.u[k];
      field[o + 3] = this.v[k];
    }
    const fresh = this.metricsFresh;
    this.metricsFresh = false;
    const snap: SimSnapshot = {
      time: this.solver.time,
      steps: this.stepCount,
      n,
      field,
      maxDepth: fresh ? new Float32Array(this.solver.maxH) : null,
      buildingDamage: new Float32Array(this.buildingDamage),
      treeState: new Uint8Array(this.treeState),
      vehicleState: new Uint8Array(this.vehicleState),
      floating: this.floating.data.slice(0, this.floating.count * FLOATING_STRIDE),
      floatingCount: this.floating.count,
      metrics: fresh ? this.latestMetrics : null,
      weather: this.weather(),
      volcano: this.volcanoState(fresh),
      newSeries: this.pendingSeries,
      events: this.events,
      computeMs: this.computeMs,
    };
    this.pendingSeries = [];
    this.events = [];
    return snap;
  }

  dispose(): void {
    this.floating.clear();
  }
}
