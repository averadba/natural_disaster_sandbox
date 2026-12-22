import { GRAVITY } from '../../core/units';

/**
 * Pyroclastic density current as a depth-averaged granular flow with Voellmy friction:
 *     ∂h/∂t + ∇·(h·u) = −w_s
 *     ∂(h·u)/∂t + ∇·(h·u⊗u) = −g·h·∇(z + h) − (u/|u|)·(μ·g·h + g·|u|²/ξ)
 * Solved with first-order upwind finite volumes on the simulation grid. w_s is the rate at
 * which particles settle out, which is what finally stops the current. Runs in real time.
 */
const DRY = 0.02; // m
const MAX_SPEED = 90; // m/s
/** Turbulent friction coefficient (m/s²). */
const XI = 1500;
/** Depth lost to settling (m/s), rising as the current slows and loses turbulence. */
const SETTLING = 0.03;
const SLOW_SETTLING = 0.18;

export const PDC_DENSITY = 12; // kg/m³, bulk density of the ash cloud that loads buildings

export class PyroclasticFlow {
  readonly n: number;
  readonly dx: number;
  readonly h: Float32Array;
  readonly u: Float32Array;
  readonly v: Float32Array;
  /** 1 where the current has passed. */
  readonly touched: Uint8Array;
  /** Fastest speed seen so far (m/s). */
  peakSpeed = 0;
  active = false;
  /** Settled depth per cell since the last call to `takeDeposit` (m of cloud). */
  private readonly deposit: Float32Array;
  private readonly friction: number;
  private readonly dh: Float32Array;
  private readonly du: Float32Array;
  private readonly dv: Float32Array;

  constructor(n: number, dx: number, friction: number) {
    this.n = n;
    this.dx = dx;
    this.friction = friction;
    const N = n * n;
    this.h = new Float32Array(N);
    this.u = new Float32Array(N);
    this.v = new Float32Array(N);
    this.touched = new Uint8Array(N);
    this.deposit = new Float32Array(N);
    this.dh = new Float32Array(N);
    this.du = new Float32Array(N);
    this.dv = new Float32Array(N);
  }

  release(cells: ArrayLike<number>, volume: number): void {
    if (volume <= 0 || cells.length === 0) return;
    const add = volume / cells.length / (this.dx * this.dx);
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i];
      // Material falls in from the collapsing column with no horizontal momentum.
      const f = this.h[k] / (this.h[k] + add);
      this.u[k] *= f;
      this.v[k] *= f;
      this.h[k] += add;
    }
    this.active = true;
  }

  /** Hands over the depth settled since the previous call. */
  takeDeposit(visit: (k: number, depth: number) => void): void {
    const d = this.deposit;
    for (let k = 0; k < d.length; k++) {
      if (d[k] <= 0) continue;
      visit(k, d[k]);
      d[k] = 0;
    }
  }

  /** Advances by dt, sub-stepping to stay stable. `wall` marks obstacles taller than the current. */
  step(dt: number, bed: Float32Array, wall: (k: number) => boolean): void {
    if (!this.active) return;
    let fastest = 1;
    for (let k = 0; k < this.h.length; k++) {
      if (this.h[k] <= DRY) continue;
      const c = Math.hypot(this.u[k], this.v[k]) + Math.sqrt(GRAVITY * this.h[k]);
      if (c > fastest) fastest = c;
    }
    // Leave room for acceleration down the steep upper flanks within the step.
    const steps = Math.max(1, Math.ceil((dt * (fastest + 10)) / (0.35 * this.dx)));
    for (let s = 0; s < steps; s++) this.substep(dt / steps, bed, wall);
  }

  private substep(dt: number, bed: Float32Array, wall: (k: number) => boolean): void {
    const { n, dx, h, u, v, dh, du, dv } = this;
    dh.fill(0);
    du.fill(0);
    dv.fill(0);
    const r = dt / dx;
    const face = (a: number, b: number, along: Float32Array) => {
      const ha = h[a];
      const hb = h[b];
      if (ha <= DRY && hb <= DRY) return;
      if (wall(a) || wall(b)) return;
      // A dry neighbour has no velocity of its own, so the front moves at the wet side's speed.
      const vel = ha <= DRY ? along[b] : hb <= DRY ? along[a] : 0.5 * (along[a] + along[b]);
      const up = vel > 0 ? a : b;
      const m = Math.min(0.24 * h[up], Math.abs(vel) * h[up] * r);
      const down = vel > 0 ? b : a;
      dh[up] -= m;
      dh[down] += m;
      du[up] -= m * u[up];
      du[down] += m * u[up];
      dv[up] -= m * v[up];
      dv[down] += m * v[up];
    };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (i < n - 1) face(k, k + 1, u);
        if (j < n - 1) face(k, k + n, v);
      }
    }
    let any = false;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (h[k] <= 0 && dh[k] <= 0) continue;
        const h1 = h[k] + dh[k];
        if (h1 <= DRY) {
          if (h1 > 0) this.deposit[k] += h1;
          h[k] = u[k] = v[k] = 0;
          continue;
        }
        let uu = (h[k] * u[k] + du[k]) / h1;
        let vv = (h[k] * v[k] + dv[k]) / h1;
        const w = i > 0 && !wall(k - 1) ? k - 1 : k;
        const e = i < n - 1 && !wall(k + 1) ? k + 1 : k;
        const s = j > 0 && !wall(k - n) ? k - n : k;
        const t = j < n - 1 && !wall(k + n) ? k + n : k;
        const gx = e === w ? 0 : (bed[e] + h[e] - bed[w] - h[w]) / ((e === k || w === k ? 1 : 2) * dx);
        const gz = s === t ? 0 : (bed[t] + h[t] - bed[s] - h[s]) / ((s === k || t === k ? 1 : 2) * dx);
        uu -= GRAVITY * gx * dt;
        vv -= GRAVITY * gz * dt;
        // Obstacles stop the component running into them.
        if ((w === k && uu < 0) || (e === k && uu > 0)) uu = 0;
        if ((s === k && vv < 0) || (t === k && vv > 0)) vv = 0;
        const speed = Math.hypot(uu, vv);
        if (speed > 0) {
          const drag = (this.friction * GRAVITY + (GRAVITY * speed * speed) / (XI * h1)) * dt;
          const kept = Math.min(Math.max(0, speed - drag), MAX_SPEED);
          uu *= kept / speed;
          vv *= kept / speed;
          if (kept > this.peakSpeed) this.peakSpeed = kept;
        }
        const settled = Math.min(h1, (speed < 5 ? SLOW_SETTLING : SETTLING) * dt);
        this.deposit[k] += settled;
        h[k] = h1 - settled;
        u[k] = uu;
        v[k] = vv;
        if (h1 > 0.2) this.touched[k] = 1;
        any = true;
      }
    }
    this.active = any;
  }
}
