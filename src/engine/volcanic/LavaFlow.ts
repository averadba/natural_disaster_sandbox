import { GRAVITY } from '../../core/units';
import { clamp } from '../../core/math';

/**
 * Lava as a cooling Bingham fluid on the simulation grid (in the spirit of the MAGFLOW
 * cellular model, Vicari et al. 2007; simplified).
 *
 * Flux per unit width between neighbouring cells, driven by the surface slope S:
 *     q = ρ·g·S·h³ / (3·μ) · (1 − 1.5·a + 0.5·a³),   a = h_cr / h,   h_cr = τ_y / (ρ·g·S)
 * Nothing moves while h ≤ h_cr. Viscosity μ and yield strength τ_y grow exponentially as lava
 * cools: μ = μ₀·10^(B_μ·(T₀ − T)), τ_y = τ₀·10^(B_τ·(T₀ − T)).
 * Cooling: radiation from the surface plus strong quenching in water. Below the solidus the
 * molten layer turns into rock, and later flows run over it.
 *
 * Lava takes hours to days in reality; `timeScale` real seconds pass per simulated second.
 */
export const LAVA_DENSITY = 2600; // kg/m³
export const VENT_TEMPERATURE = 1400; // K
export const SOLIDUS = 1000; // K
const AMBIENT = 300;
const HEAT_CAPACITY = 1150; // J/(kg·K)
const RADIATION = 0.9 * 5.67e-8 * 0.35; // emissivity · σ · share not insulated by crust
const WATER_COOLING = 2.5e5; // W/m²
const VISCOSITY_COOLING = 0.007; // 1/K
const YIELD_COOLING = 0.006; // 1/K
/** Front speed limit in simulated m/s, for numerical robustness. */
const MAX_SPEED = 12;

export interface LavaOptions {
  n: number;
  dx: number;
  /** Viscosity at the vent (Pa·s). */
  viscosity: number;
  timeScale: number;
}

export class LavaFlow {
  readonly n: number;
  readonly dx: number;
  readonly timeScale: number;
  /** Ground plus solidified lava (m). */
  readonly bed: Float32Array;
  /** Molten thickness (m). */
  readonly h: Float32Array;
  /** Solidified thickness (m). */
  readonly solid: Float32Array;
  /** Temperature of the uppermost lava (K). */
  readonly temperature: Float32Array;
  readonly viscosity: number;
  readonly yieldStrength: number;
  erupted = 0;
  private readonly block: Float32Array;
  private readonly fx: Float32Array;
  private readonly fz: Float32Array;
  private readonly heat: Float32Array;

  /** `block` is shared with the owner; cells at ≥ 0.95 are solid walls. */
  constructor(opts: LavaOptions, ground: Float32Array, block: Float32Array) {
    const { n } = opts;
    this.n = n;
    this.dx = opts.dx;
    this.timeScale = opts.timeScale;
    this.viscosity = opts.viscosity;
    this.yieldStrength = 300 * Math.sqrt(opts.viscosity / 1000);
    this.bed = new Float32Array(ground);
    this.block = block;
    this.h = new Float32Array(n * n);
    this.solid = new Float32Array(n * n);
    this.temperature = new Float32Array(n * n).fill(AMBIENT);
    this.heat = new Float32Array(n * n);
    this.fx = new Float32Array((n + 1) * n);
    this.fz = new Float32Array(n * (n + 1));
  }

  thickness(k: number): number {
    return this.h[k] + this.solid[k];
  }

  /** Adds `volume` m³ of fresh lava spread over the vent cells. */
  erupt(cells: ArrayLike<number>, volume: number): void {
    if (volume <= 0 || cells.length === 0) return;
    const add = volume / cells.length / (this.dx * this.dx);
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i];
      const h = this.h[k];
      this.temperature[k] = h > 0 ? (this.temperature[k] * h + VENT_TEMPERATURE * add) / (h + add) : VENT_TEMPERATURE;
      this.h[k] = h + add;
    }
    this.erupted += volume;
  }

  /** Depth change (m) carried across a face in one step; positive from cell a to cell b. */
  private transfer(a: number, b: number, dt: number): number {
    const { h, bed, block, dx } = this;
    if (block[a] >= 0.95 || block[b] >= 0.95) return 0;
    const drop = bed[a] + h[a] - bed[b] - h[b];
    const donor = drop > 0 ? a : b;
    const hd = h[donor];
    if (hd < 1e-3) return 0;
    const slope = Math.abs(drop) / dx;
    const cooled = Math.max(0, VENT_TEMPERATURE - this.temperature[donor]);
    const weight = LAVA_DENSITY * GRAVITY * slope;
    const ratio = (this.yieldStrength * Math.pow(10, YIELD_COOLING * cooled)) / (weight * hd);
    if (!(ratio < 1)) return 0;
    const mu = this.viscosity * Math.pow(10, VISCOSITY_COOLING * cooled);
    const q = ((weight * hd * hd * hd) / (3 * mu)) * (1 - 1.5 * ratio + 0.5 * ratio ** 3) * this.timeScale;
    // The first limit keeps the explicit scheme stable; the second bounds the front speed.
    const moved = Math.min((q * dt) / dx, 0.2 * Math.abs(drop), (MAX_SPEED * hd * dt) / dx) * (1 - Math.max(block[a], block[b]));
    return drop > 0 ? moved : -moved;
  }

  /** Advances by dt simulated seconds. `waterDepth` cools submerged lava. */
  step(dt: number, waterDepth: Float32Array): void {
    const { n, h, fx, fz, heat, temperature: T } = this;
    const n1 = n + 1;
    for (let j = 0; j < n; j++) for (let i = 1; i < n; i++) fx[j * n1 + i] = h[j * n + i - 1] > 0 || h[j * n + i] > 0 ? this.transfer(j * n + i - 1, j * n + i, dt) : 0;
    for (let j = 1; j < n; j++) for (let i = 0; i < n; i++) fz[j * n + i] = h[(j - 1) * n + i] > 0 || h[j * n + i] > 0 ? this.transfer((j - 1) * n + i, j * n + i, dt) : 0;

    for (let k = 0; k < n * n; k++) heat[k] = h[k] * T[k];
    // Never remove more than a cell holds.
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (h[k] <= 0) continue;
        const w = j * n1 + i;
        const s = k;
        const out = Math.max(0, -fx[w]) + Math.max(0, fx[w + 1]) + Math.max(0, -fz[s]) + Math.max(0, fz[s + n]);
        if (out <= h[k]) continue;
        const f = h[k] / out;
        if (fx[w] < 0) fx[w] *= f;
        if (fx[w + 1] > 0) fx[w + 1] *= f;
        if (fz[s] < 0) fz[s] *= f;
        if (fz[s + n] > 0) fz[s + n] *= f;
      }
    }
    const move = (a: number, b: number, amount: number) => {
      if (amount === 0) return;
      const d = amount > 0 ? a : b;
      const r = amount > 0 ? b : a;
      const m = Math.abs(amount);
      h[d] -= m;
      h[r] += m;
      heat[d] -= m * T[d];
      heat[r] += m * T[d];
    };
    for (let j = 0; j < n; j++) for (let i = 1; i < n; i++) move(j * n + i - 1, j * n + i, fx[j * n1 + i]);
    for (let j = 1; j < n; j++) for (let i = 0; i < n; i++) move((j - 1) * n + i, j * n + i, fz[j * n + i]);

    const real = dt * this.timeScale;
    for (let k = 0; k < n * n; k++) {
      if (h[k] <= 1e-5) {
        if (h[k] < 0) h[k] = 0;
        if (this.solid[k] > 0) T[k] = this.cool(T[k], 1, waterDepth[k], real);
        continue;
      }
      T[k] = this.cool(clamp(heat[k] / h[k], AMBIENT, VENT_TEMPERATURE), h[k], waterDepth[k], real);
      if (T[k] < SOLIDUS) {
        this.solid[k] += h[k];
        this.bed[k] += h[k];
        h[k] = 0;
      }
    }
  }

  private cool(T: number, h: number, water: number, seconds: number): number {
    const flux = RADIATION * (T ** 4 - AMBIENT ** 4) + (water > 0.05 ? WATER_COOLING * ((T - AMBIENT) / 1000) : 0);
    return Math.max(AMBIENT, T - (flux * seconds) / (LAVA_DENSITY * HEAT_CAPACITY * Math.max(0.3, h)));
  }

  totalVolume(): number {
    let s = 0;
    for (let k = 0; k < this.h.length; k++) s += this.h[k] + this.solid[k];
    return s * this.dx * this.dx;
  }
}
