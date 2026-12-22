import { GRAVITY } from '../../core/units';
import { clamp } from '../../core/math';
import { Rng } from '../../core/rng';
import type { VolcanoMetrics } from '../../engine/analytics/metrics';
import { DAMAGE_THRESHOLDS } from '../../engine/damage/damageModel';
import { FloatKind } from '../../engine/debris/floatingObjects';
import { cellCenter, cellIndexAt, type SimWorld } from '../../engine/environment/rasterize';
import { MATERIALS, type EnvironmentConfig, type MaterialType, type VolcanoShape } from '../../engine/environment/types';
import { coneFraction, headingOffset } from '../../engine/terrain/volcano';
import { ashShare, DRY_ASH_DENSITY, WET_ASH_DENSITY } from '../../engine/volcanic/ashfall';
import { BOMB_STRIDE, Bombs, type BombTarget } from '../../engine/volcanic/Bombs';
import { LavaFlow, SOLIDUS, VENT_TEMPERATURE } from '../../engine/volcanic/LavaFlow';
import { PDC_DENSITY, PyroclasticFlow } from '../../engine/volcanic/PyroclasticFlow';
import { ashDamageIndex, ashLoad, blastDamageIndex, dynamicPressure, fireLimit, FIRE_RATE, impactDamage, lavaDamageRate } from '../../engine/volcanic/volcanicDamage';
import { CoastalSimulation } from '../shared/CoastalSimulation';
import type { SimEvent, SimulationOptions, TimelineMarker, VolcanoState, WeatherState } from '../types';
import { Eruption, LAVA_TIME_SCALE } from './eruption';
import type { VolcanoParams } from './params';

const HAZARD_INTERVAL = 0.25; // s
/** Mudflows are about 1.7× denser than water and hit correspondingly harder. */
const LAHAR_DENSITY_RATIO = 1.7;
/** Share of the wind aloft felt at ground level. */
const SURFACE_WIND = 0.3;
/** Rock colder than this no longer ignites anything (K). */
const IGNITION = 700;

type Cause = 'lava' | 'ash' | 'pyroclastic' | 'bombs' | 'fire';

/** Chance that contact with lava or a pyroclastic flow sets a building alight. */
const FLAMMABILITY: Record<MaterialType, number> = { wood: 0.9, masonry: 0.45, steel: 0.3, 'reinforced-concrete': 0.25 };

interface Phase extends TimelineMarker {
  tone: 'info' | 'warn' | 'danger';
}

function eruptionPhases(e: Eruption): Phase[] {
  const p = e.params;
  const D = p.duration;
  const phases: Phase[] = [{ time: 0.05 * D, label: 'Eruption begins', tone: 'warn' }];
  if (p.effusionRate > 0) phases.push({ time: 0.1 * D, label: p.fissureDistance > 0 ? 'Fissure opens: lava on the flank' : 'Lava rises in the crater', tone: 'warn' });
  e.pdcTimes.forEach((time) => phases.push({ time, label: 'Column collapse: pyroclastic flow', tone: 'danger' }));
  if (p.plumeHeight >= 8) phases.push({ time: 0.45 * D, label: 'Eruption at its peak', tone: 'danger' });
  if (p.laharVolume > 0) phases.push({ time: e.laharStart, label: 'Rain sets off a mudflow', tone: 'danger' });
  return phases.sort((a, b) => a.time - b.time);
}

function requireVolcano(world: SimWorld): VolcanoShape {
  if (!world.volcano) throw new Error('This environment has no volcano. Reset the environment and try again.');
  return world.volcano;
}

/** Eruption hazards acting on the shared engine: ash, bombs, lava, pyroclastic flows and mudflows. */
export class VolcanoSimulation extends CoastalSimulation {
  readonly params: VolcanoParams;
  readonly eruption: Eruption;
  readonly lava: LavaFlow;
  readonly pyroclastic: PyroclasticFlow;
  readonly bombs: Bombs;
  /** Ash thickness on the ground (m). */
  readonly ash: Float32Array;
  readonly burning: Uint8Array;
  /** Damage index attributable to each cause per building. */
  readonly causes: Record<Cause, Float32Array>;
  private readonly volcano: VolcanoShape;
  private readonly phases: Phase[];
  private readonly ashShares: Float32Array;
  private readonly townCells: Int32Array;
  private readonly townShare: number;
  private readonly lavaCells: number[];
  private readonly columnCells: number[];
  private readonly laharCells: number[];
  private readonly lavaSeen: Float32Array;
  private readonly materials: MaterialType[];
  private readonly quality: Float32Array;
  private readonly fireLuck: Float32Array;
  private readonly burnt: Uint8Array;
  private readonly tall: Uint8Array;
  private readonly bombTarget: BombTarget;
  private readonly isWall = (k: number): boolean => this.tall[k] === 1 && this.block[k] >= 0.95;
  private nextPhase = 0;
  private hazardTimer = 0;
  private bombDebt = 0;
  private wetness = 0;
  private laharMoving = false;
  private buildingsHit = 0;
  private lavaReachedBuildings = false;
  private lavaReachedSea = false;
  private notices: Omit<Phase, 'time'>[] = [];

  constructor(world: SimWorld, params: VolcanoParams, env: EnvironmentConfig, options: SimulationOptions) {
    const volcano = requireVolcano(world);
    super(world, env, options, { gravity: GRAVITY, duration: params.duration, designRise: 5, frontThreshold: 0.6, createForcing: () => () => 0 });
    this.params = params;
    this.volcano = volcano;
    this.eruption = new Eruption(params);
    this.phases = eruptionPhases(this.eruption);
    const { grid, land } = world;
    const { n, dx, size } = grid;
    const N = n * n;
    this.lava = new LavaFlow({ n, dx, viscosity: Math.pow(10, params.lavaViscosity), timeScale: LAVA_TIME_SCALE }, world.bed, this.block);
    this.pyroclastic = new PyroclasticFlow(n, dx, params.pdcFriction);
    this.bombs = new Bombs(new Rng(`${env.seed}:bombs`));
    this.ash = new Float32Array(N);
    this.lavaSeen = new Float32Array(N);
    this.ashShares = new Float32Array(N);

    const breach = volcano.breachHeading;
    const crater: number[] = [];
    const column: number[] = [];
    const lahar: number[] = [];
    const town: number[] = [];
    let townShare = 0;
    for (let k = 0; k < N; k++) {
      const [x, z] = cellCenter(grid, k % n, Math.floor(k / n));
      const s = coneFraction(volcano, x, z);
      const r = s * volcano.radius;
      const off = Math.abs(headingOffset(volcano, x, z, breach));
      this.ashShares[k] = ashShare(volcano, params.windSpeed, this.eruption.windHeading, x, z);
      if (r < 0.5 * volcano.craterRadius) crater.push(k);
      if (r > volcano.craterRadius && r < 2.2 * volcano.craterRadius && off < 1.2) column.push(k);
      if (s > 0.38 && s < 0.5 && off < 0.8) lahar.push(k);
      if (land[k] && s > 1) {
        town.push(k);
        townShare += this.ashShares[k];
      }
    }
    this.columnCells = column;
    this.laharCells = lahar;
    this.townCells = Int32Array.from(town);
    this.townShare = town.length ? townShare / town.length : 0;
    this.lavaCells = params.fissureDistance > 0 ? this.fissureCells(params.fissureDistance) : crater;

    // Individual buildings vary around the typical strength for their material.
    const rng = new Rng(`${env.seed}:volcanic-damage`);
    const count = world.buildings.length;
    const base = Math.sqrt(env.buildingResistance * env.durability);
    this.materials = world.buildings.map((b) => MATERIALS[b.materialIndex] ?? 'masonry');
    this.quality = Float32Array.from({ length: count }, () => base * (0.8 + 0.4 * rng.next()));
    this.fireLuck = Float32Array.from({ length: count }, () => rng.next());
    this.burning = new Uint8Array(count);
    this.burnt = new Uint8Array(count);
    this.causes = { lava: new Float32Array(count), ash: new Float32Array(count), pyroclastic: new Float32Array(count), bombs: new Float32Array(count), fire: new Float32Array(count) };
    this.tall = new Uint8Array(N);
    world.buildings.forEach((b) => {
      if (b.solid && b.height > 15) b.cells.forEach((k) => (this.tall[k] = 1));
    });

    this.bombTarget = {
      half: size / 2,
      surface: (x, z) => {
        const k = cellIndexAt(grid, x, z);
        const b = world.cellBuilding[k];
        const roof = b >= 0 && this.buildingDamage[b] < DAMAGE_THRESHOLDS[4] ? world.buildings[b].height : 0;
        return Math.max(0, this.solver.bed[k]) + roof;
      },
      impact: (x, z, energy) => {
        const b = world.cellBuilding[cellIndexAt(grid, x, z)];
        if (b < 0) return;
        const bd = world.buildings[b];
        // Small buildings do not fill their cell, so many bombs land beside them.
        if (Math.abs(x - bd.x) > Math.sqrt(bd.area) * 0.6 || Math.abs(z - bd.z) > Math.sqrt(bd.area) * 0.6) return;
        this.buildingsHit++;
        this.harm('bombs', b, impactDamage(energy, this.materials[b], this.quality[b], bd.area));
        this.ignite(b, 0.7);
      },
    };
  }

  /** Cells along a radial fissure on the seaward flank. */
  private fissureCells(distance: number): number[] {
    const { grid } = this.world;
    const v = this.volcano;
    const cells = new Set<number>();
    for (let r = distance - 50; r <= distance + 30; r += grid.dx / 2) cells.add(cellIndexAt(grid, v.x + Math.sin(v.breachHeading) * r, v.z - Math.cos(v.breachHeading) * r));
    return [...cells];
  }

  get markers(): TimelineMarker[] {
    return this.phases.map(({ time, label }) => ({ time, label }));
  }

  protected emitEvents(t: number, out: SimEvent[]): void {
    while (this.nextPhase < this.phases.length && t >= this.phases[this.nextPhase].time) {
      const { label, tone } = this.phases[this.nextPhase++];
      out.push({ type: 'phase', label, tone, time: t });
    }
    for (const { label, tone } of this.notices.splice(0)) out.push({ type: 'phase', label, tone, time: t });
  }

  protected override fluidDensity(): number {
    return LAHAR_DENSITY_RATIO;
  }

  protected override beforeStep(dt: number): void {
    const t = this.solver.time;
    const e = this.eruption;
    const p = this.params;

    this.bombDebt += p.bombRate * e.explosivity(t) * dt;
    while (this.bombDebt >= 1) {
      this.bombDebt--;
      this.bombs.launch(this.volcano.x, this.ventHeight(), this.volcano.z, p.ejectionSpeed);
    }
    this.bombs.step(dt, this.bombTarget);

    this.pyroclastic.release(this.columnCells, p.pdcVolume * 1000 * e.pdcRate(t) * dt);
    this.pyroclastic.step(dt, this.solver.bed, this.isWall);

    const lahar = p.laharVolume * 1000 * e.laharRate(t) * dt;
    if (lahar > 0) {
      this.laharMoving = true;
      const depth = lahar / this.laharCells.length / (this.solver.dx * this.solver.dx);
      for (const k of this.laharCells) this.solver.h[k] += depth;
    }

    this.hazardTimer += dt;
    if (this.hazardTimer < HAZARD_INTERVAL) return;
    this.updateGround(this.hazardTimer, t);
    this.updateImpacts(this.hazardTimer);
    this.hazardTimer = 0;
  }

  private ventHeight(): number {
    const { x, z } = this.volcano;
    return this.solver.bed[cellIndexAt(this.world.grid, x, z)] + 8;
  }

  /** Advances lava and ash and raises the bed that water flows over. */
  private updateGround(dt: number, t: number): void {
    const { solver, lava, ash, lavaSeen } = this;
    lava.erupt(this.lavaCells, this.eruption.effusion(t) * LAVA_TIME_SCALE * dt);
    lava.step(dt, solver.h);
    const fall = this.eruption.ashRate(t) * (this.params.ashThickness / 100) * dt;
    this.wetness = Math.max(this.wetness, this.eruption.rain(t));
    const sea = solver.restDepth;
    for (let k = 0; k < ash.length; k++) {
      ash[k] += fall * this.ashShares[k];
      const total = lava.thickness(k);
      const rise = total - lavaSeen[k];
      if (rise === 0) continue;
      lavaSeen[k] = total;
      solver.bed[k] += rise;
      // Lava displaces water, so the surface stays level until the sea is filled in.
      if (sea[k] > 0) {
        solver.h[k] = clamp(solver.h[k] - rise, 0, sea[k] + 5);
        if (total > 0.3 && !this.lavaReachedSea) {
          this.lavaReachedSea = true;
          this.notices.push({ label: 'Lava is pouring into the water', tone: 'warn' });
        }
      }
    }
    // The cloud's deposit is dense ash once it has settled.
    this.pyroclastic.takeDeposit((k, depth) => {
      ash[k] += (depth * PDC_DENSITY) / DRY_ASH_DENSITY;
    });
  }

  /** Adds damage to a building and records what caused it. */
  private harm(cause: Cause, b: number, amount: number): void {
    if (amount <= 0 || this.buildingDamage[b] >= 1) return;
    this.causes[cause][b] += amount;
    this.buildingDamage[b] = Math.min(1, this.buildingDamage[b] + amount);
    this.onDamageChanged(b);
  }

  private ignite(b: number, exposure: number): void {
    if (this.burning[b] || this.burnt[b]) return;
    if (this.fireLuck[b] < FLAMMABILITY[this.materials[b]] * exposure) this.burning[b] = 1;
  }

  private updateImpacts(dt: number): void {
    const { world, lava, pyroclastic: pdc, ash } = this;
    const density = DRY_ASH_DENSITY + (WET_ASH_DENSITY - DRY_ASH_DENSITY) * this.wetness;
    for (let b = 0; b < world.buildings.length; b++) {
      const bd = world.buildings[b];
      const material = this.materials[b];
      const quality = this.quality[b];
      let pressure = 0;
      let hot = 0;
      for (let s = 0; s < bd.samples.length; s++) {
        const k = bd.samples[s];
        if (pdc.active && pdc.h[k] > 0.3) pressure = Math.max(pressure, dynamicPressure(PDC_DENSITY, Math.hypot(pdc.u[k], pdc.v[k])));
        if (lava.temperature[k] > IGNITION) hot = Math.max(hot, lava.thickness(k));
      }
      if (pressure > 0) {
        this.harm('pyroclastic', b, blastDamageIndex(pressure, material, quality) - this.causes.pyroclastic[b]);
        this.ignite(b, 1);
      }
      if (hot > 0.1) {
        this.harm('lava', b, lavaDamageRate(hot, material, quality) * dt);
        this.ignite(b, 1.5);
        if (!this.lavaReachedBuildings) {
          this.lavaReachedBuildings = true;
          this.notices.push({ label: 'Lava has reached buildings', tone: 'danger' });
        }
      }
      this.harm('ash', b, ashDamageIndex(ashLoad(ash[bd.cells[0]], density), material, quality, bd.height) - this.causes.ash[b]);
      if (this.burning[b]) {
        if (this.buildingDamage[b] < fireLimit(material)) this.harm('fire', b, FIRE_RATE * dt);
        else {
          this.burning[b] = 0;
          this.burnt[b] = 1;
        }
      }
    }

    for (let i = 0; i < world.trees.length; i++) {
      if (this.treeState[i] >= 2) continue;
      const k = world.trees[i].cell;
      if (lava.temperature[k] > IGNITION && lava.thickness(k) > 0.2) this.treeState[i] = 4;
      else if (pdc.active && pdc.h[k] > 0.3) this.treeState[i] = dynamicPressure(PDC_DENSITY, Math.hypot(pdc.u[k], pdc.v[k])) > 2 ? 3 : 4;
      else if (ash[k] > 0.35) this.treeState[i] = 1;
    }
    if (!pdc.active) return;
    for (let i = 0; i < world.vehicles.length; i++) {
      if (this.vehicleState[i]) continue;
      const ve = world.vehicles[i];
      const k = ve.cell;
      if (pdc.h[k] <= 0.3 || dynamicPressure(PDC_DENSITY, Math.hypot(pdc.u[k], pdc.v[k])) < 4) continue;
      this.vehicleState[i] = 1;
      this.floating.add(FloatKind.Vehicle, ve.id, ve.x, ve.z, this.solver.bed[k] + 0.5, 1, ve.yaw, pdc.u[k] * 0.5, pdc.v[k] * 0.5);
    }
  }

  /** The sea stays calm, so nothing counts as flooding from the sea. */
  protected override seaReachLevel(): number {
    return 0.3;
  }

  private townAsh(): number {
    let sum = 0;
    for (let i = 0; i < this.townCells.length; i++) sum += this.ash[this.townCells[i]];
    return this.townCells.length ? sum / this.townCells.length : 0;
  }

  protected override volcanoMetrics(): VolcanoMetrics {
    const { grid } = this.world;
    const { n, dx } = grid;
    const v = this.volcano;
    const t = this.solver.time;
    let lavaCells = 0;
    let pdcCells = 0;
    let lavaReach = 0;
    let front = { x: v.x, z: v.z, r: -1 };
    for (let k = 0; k < n * n; k++) {
      const lava = this.lava.thickness(k) > 0.1;
      if (this.pyroclastic.touched[k]) pdcCells++;
      if (!lava && !this.pyroclastic.touched[k]) continue;
      const [x, z] = cellCenter(grid, k % n, Math.floor(k / n));
      const r = Math.hypot(x - v.x, z - v.z);
      if (lava) {
        lavaCells++;
        lavaReach = Math.max(lavaReach, r);
      }
      const leading = this.pyroclastic.active ? this.pyroclastic.h[k] > 0.3 : lava;
      if (leading && r > front.r) front = { x, z, r };
    }
    const count = (a: Float32Array) => a.reduce((c, d) => c + (d >= DAMAGE_THRESHOLDS[0] ? 1 : 0), 0);
    let treesBurned = 0;
    for (let i = 0; i < this.treeState.length; i++) if (this.treeState[i] === 4) treesBurned++;
    return {
      columnHeight: this.eruption.columnHeight(t),
      magmaFlux: this.eruption.magmaFlux(t),
      townAsh: this.townAsh(),
      lavaArea: lavaCells * dx * dx,
      lavaVolume: this.lava.erupted,
      lavaReach,
      pdcArea: pdcCells * dx * dx,
      pdcPeakSpeed: this.pyroclastic.peakSpeed,
      pdcActive: this.pyroclastic.active,
      laharActive: this.laharMoving,
      bombsLanded: this.bombs.landed,
      bombHits: this.buildingsHit,
      buildingsBurning: this.burning.reduce((a, b) => a + b, 0),
      treesBurned,
      damagedBy: { lava: count(this.causes.lava), ash: count(this.causes.ash), pyroclastic: count(this.causes.pyroclastic), bombs: count(this.causes.bombs), fire: count(this.causes.fire) },
      frontX: front.x,
      frontZ: front.z,
    };
  }

  protected override volcanoState(fresh: boolean): VolcanoState {
    const { lava, pyroclastic: pdc, bombs } = this;
    const N = lava.h.length;
    const t = this.solver.time;
    const e = this.eruption;
    const surface = new Float32Array(N * 2);
    for (let k = 0; k < N; k++) {
      surface[k * 2] = lava.thickness(k);
      // 1 = vent temperature, 0 = just solidified; below zero it keeps cooling.
      surface[k * 2 + 1] = (lava.temperature[k] - SOLIDUS) / (VENT_TEMPERATURE - SOLIDUS);
    }
    let current: Float32Array | null = null;
    if (pdc.active) {
      current = new Float32Array(N * 3);
      for (let k = 0; k < N; k++) {
        current[k * 3] = pdc.h[k];
        current[k * 3 + 1] = pdc.u[k];
        current[k * 3 + 2] = pdc.v[k];
      }
    }
    return {
      lava: surface,
      pyroclastic: current,
      ash: fresh ? new Float32Array(this.ash) : null,
      bombs: bombs.data.slice(0, bombs.count * BOMB_STRIDE),
      burning: new Uint8Array(this.burning),
      columnHeight: e.columnHeight(t),
      explosivity: e.explosivity(t),
      effusion: this.params.effusionRate > 0 ? e.effusion(t) / this.params.effusionRate : 0,
      darkness: e.darkness(t, this.townShare),
      townAsh: this.townAsh(),
      windHeading: e.windHeading,
      windSpeed: this.params.windSpeed,
    };
  }

  protected override weather(): WeatherState {
    const wind = this.params.windSpeed * SURFACE_WIND;
    const a = this.eruption.windHeading;
    return { windX: Math.sin(a) * wind, windZ: -Math.cos(a) * wind, gust: wind * 1.3, rain: this.eruption.rain(this.solver.time), seaLevel: 0 };
  }
}
