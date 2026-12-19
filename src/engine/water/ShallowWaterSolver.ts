import { GRAVITY, SOLVER_DRY_EPS } from '../../core/units';

/**
 * Terrain-aware 2D shallow-water solver using the local-inertial approximation
 * (Bates et al., 2010; de Almeida et al., 2012) on a staggered (Arakawa C) grid.
 *
 * State:
 *   h  — water depth at cell centres (m)
 *   qx — unit-width discharge across x-faces ((n+1)·n values, m²/s)
 *   qz — unit-width discharge across z-faces (n·(n+1) values, m²/s)
 *
 * Momentum (per face, semi-implicit Manning friction):
 *   q⁺ = [θ·q + (1−θ)/2·(q₋ + q₊) − g·h_f·Δt·∂η/∂x] / [1 + g·Δt·n²·|q| / h_f^(7/3) + Δt·K_b·b]
 * Continuity (finite volume, exactly mass conserving):
 *   h⁺ = h + Δt/Δx · (Σ q_in − Σ q_out)
 *
 * h_f = max(η_L, η_R) − max(z_L, z_R) is the flow depth at the face, which handles
 * wetting and drying over arbitrary terrain. Outgoing fluxes are limited so a cell
 * can never drain more water than it holds (positivity preserving).
 */
export interface SolverOptions {
  n: number;
  dx: number;
  gravity?: number;
  /** de Almeida θ weighting (1 = no smoothing). */
  theta?: number;
  /** Velocity cap for robustness (m/s). */
  maxVelocity?: number;
  /** Extra linear drag for partially obstructed cells (1/s at full obstruction). */
  blockDrag?: number;
}

/** Wind stress is ignored on films thinner than this (m). */
const WIND_MIN_DEPTH = 0.02;

/** Offshore boundary forcing: water-surface elevation (m) at position x (m) and time t (s). */
export type BoundaryForcing = (x: number, t: number) => number;

export class ShallowWaterSolver {
  readonly n: number;
  readonly dx: number;
  readonly g: number;
  readonly theta: number;
  readonly maxVelocity: number;
  readonly blockDrag: number;

  readonly bed: Float32Array;
  readonly manning2: Float32Array;
  readonly block: Float32Array;
  readonly h: Float32Array;
  readonly qx: Float32Array;
  readonly qz: Float32Array;
  /** Peak depth reached in each cell since initialisation (m). */
  readonly maxH: Float32Array;
  private readonly scale: Float32Array;
  private readonly qxNew: Float32Array;
  private readonly qzNew: Float32Array;
  /** Initial still-water depth (also used by radiation boundaries). */
  readonly restDepth: Float32Array;
  time = 0;
  /** Quasi-steady mean sea level imposed at the open boundaries, e.g. storm surge + tide (m). */
  seaLevel = 0;
  /** Kinematic wind stress τ/ρ_water on the surface along x and z (m²/s²). */
  windStressX = 0;
  windStressZ = 0;
  boundaryInflow = 0;
  boundaryOutflow = 0;

  constructor(opts: SolverOptions, bed: Float32Array, manning: Float32Array, block: Float32Array, initialDepth: Float32Array) {
    const { n } = opts;
    this.n = n;
    this.dx = opts.dx;
    this.g = opts.gravity ?? GRAVITY;
    this.theta = opts.theta ?? 0.8;
    this.maxVelocity = opts.maxVelocity ?? 18;
    this.blockDrag = opts.blockDrag ?? 1.5;
    this.bed = bed;
    this.block = block;
    this.manning2 = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) this.manning2[k] = manning[k] * manning[k];
    this.h = new Float32Array(initialDepth);
    this.maxH = new Float32Array(n * n);
    this.restDepth = new Float32Array(initialDepth);
    this.qx = new Float32Array((n + 1) * n);
    this.qz = new Float32Array(n * (n + 1));
    this.qxNew = new Float32Array((n + 1) * n);
    this.qzNew = new Float32Array(n * (n + 1));
    this.scale = new Float32Array(n * n);
  }

  /** Largest stable time step for a given maximum expected depth and velocity (CFL). */
  static stableTimeStep(dx: number, maxDepth: number, gravity = GRAVITY, maxVelocity = 20, cfl = 0.6): number {
    return (cfl * dx) / (Math.sqrt(gravity * Math.max(0.1, maxDepth)) + maxVelocity);
  }

  setBlock(k: number, value: number): void {
    this.block[k] = value;
  }

  isSolid(k: number): boolean {
    return this.block[k] >= 0.95;
  }

  eta(k: number): number {
    return this.bed[k] + this.h[k];
  }

  /** Cell-centred velocity components (m/s). */
  velocity(i: number, j: number, out: { u: number; v: number }): void {
    const n = this.n;
    const k = j * n + i;
    const hk = this.h[k];
    if (hk < 0.05) {
      out.u = 0;
      out.v = 0;
      return;
    }
    const qxc = 0.5 * (this.qx[j * (n + 1) + i] + this.qx[j * (n + 1) + i + 1]);
    const qzc = 0.5 * (this.qz[j * n + i] + this.qz[(j + 1) * n + i]);
    // Use a minimum effective depth so thin films adjacent to deep water do not
    // produce unphysical velocities, then cap the magnitude.
    const he = Math.max(hk, 0.3);
    let u = qxc / he;
    let v = qzc / he;
    const s = Math.hypot(u, v);
    if (s > this.maxVelocity) {
      u *= this.maxVelocity / s;
      v *= this.maxVelocity / s;
    }
    out.u = u;
    out.v = v;
  }

  totalVolume(): number {
    let s = 0;
    for (let k = 0; k < this.h.length; k++) s += this.h[k];
    return s * this.dx * this.dx;
  }

  step(dt: number, forcing: BoundaryForcing): void {
    const { n, dx, g, theta } = this;
    const bed = this.bed;
    const h = this.h;
    const qx = this.qx;
    const qz = this.qz;
    const qxN = this.qxNew;
    const qzN = this.qzNew;
    const m2 = this.manning2;
    const block = this.block;
    const vmax = this.maxVelocity;
    const kb = this.blockDrag;
    const eps = SOLVER_DRY_EPS;
    const n1 = n + 1;
    const half = (n * dx) / 2;
    const sea = this.seaLevel;
    const windX = this.windStressX * dt;
    const windZ = this.windStressZ * dt;

    // --- Momentum: x faces ---
    for (let j = 0; j < n; j++) {
      const row = j * n;
      const frow = j * n1;
      qxN[frow] = 0;
      qxN[frow + n] = 0;
      for (let i = 1; i < n; i++) {
        const l = row + i - 1;
        const r = l + 1;
        const f = frow + i;
        const bl = block[l];
        const br = block[r];
        if (bl >= 0.95 || br >= 0.95) {
          qxN[f] = 0;
          continue;
        }
        const etaL = bed[l] + h[l];
        const etaR = bed[r] + h[r];
        const hf = Math.max(etaL, etaR) - Math.max(bed[l], bed[r]);
        if (hf <= eps) {
          qxN[f] = 0;
          continue;
        }
        const q0 = qx[f];
        const qb = theta * q0 + (1 - theta) * 0.5 * (qx[f - 1] + qx[f + 1]);
        const nn = 0.5 * (m2[l] + m2[r]);
        const denom = 1 + (g * dt * nn * Math.abs(q0)) / Math.pow(hf, 7 / 3) + dt * kb * Math.max(bl, br);
        let q = (qb - g * hf * dt * ((etaR - etaL) / dx) + (hf > WIND_MIN_DEPTH ? windX : 0)) / denom;
        const cap = vmax * hf;
        if (q > cap) q = cap;
        else if (q < -cap) q = -cap;
        qxN[f] = q;
      }
    }

    // --- Momentum: z faces (interior) ---
    for (let j = 1; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const s = (j - 1) * n + i;
        const nC = s + n;
        const f = j * n + i;
        const bs = block[s];
        const bn = block[nC];
        if (bs >= 0.95 || bn >= 0.95) {
          qzN[f] = 0;
          continue;
        }
        const etaS = bed[s] + h[s];
        const etaN = bed[nC] + h[nC];
        const hf = Math.max(etaS, etaN) - Math.max(bed[s], bed[nC]);
        if (hf <= eps) {
          qzN[f] = 0;
          continue;
        }
        const q0 = qz[f];
        const qb = theta * q0 + (1 - theta) * 0.5 * (qz[f - n] + qz[f + n]);
        const nn = 0.5 * (m2[s] + m2[nC]);
        const denom = 1 + (g * dt * nn * Math.abs(q0)) / Math.pow(hf, 7 / 3) + dt * kb * Math.max(bs, bn);
        let q = (qb - g * hf * dt * ((etaN - etaS) / dx) + (hf > WIND_MIN_DEPTH ? windZ : 0)) / denom;
        const cap = vmax * hf;
        if (q > cap) q = cap;
        else if (q < -cap) q = -cap;
        qzN[f] = q;
      }
    }

    // --- Boundaries ---
    const tNext = this.time + dt;
    // Offshore (south, j = 0): Flather-type condition q = c·(2·η_in + η_sea − η) admits the
    // incoming wave while letting reflected waves radiate out of the domain. The slowly
    // varying mean level η_sea is not doubled: at rest the domain settles to η = η_sea.
    for (let i = 0; i < n; i++) {
      const k = i;
      const d0 = this.restDepth[k];
      if (d0 <= 0.5) {
        qzN[i] = 0;
        continue;
      }
      const c = Math.sqrt(g * d0);
      const x = -half + (i + 0.5) * dx;
      const etaIn = forcing(x, tNext);
      let q = c * (2 * etaIn + sea - (bed[k] + h[k]));
      const cap = vmax * Math.max(0.5, d0 + etaIn + sea);
      if (q > cap) q = cap;
      else if (q < -cap) q = -cap;
      qzN[i] = q;
    }
    // Inland (north) boundary is a wall.
    for (let i = 0; i < n; i++) qzN[n * n + i] = 0;
    // Lateral boundaries: radiate outgoing waves where the sea is deep enough, wall otherwise.
    for (let j = 0; j < n; j++) {
      const kW = j * n;
      const kE = j * n + n - 1;
      const dW = this.restDepth[kW];
      const dE = this.restDepth[kE];
      qxN[j * n1] = dW > 0.5 ? -Math.sqrt(g * dW) * (bed[kW] + h[kW] - sea) : 0;
      qxN[j * n1 + n] = dE > 0.5 ? Math.sqrt(g * dE) * (bed[kE] + h[kE] - sea) : 0;
    }

    // --- Positivity limiter: scale outgoing fluxes of cells that would go negative ---
    const sc = this.scale;
    const ratio = dt / dx;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const fw = j * n1 + i;
        const fs = j * n + i;
        const out =
          ratio *
          (Math.max(0, qxN[fw + 1]) + Math.max(0, -qxN[fw]) + Math.max(0, qzN[fs + n]) + Math.max(0, -qzN[fs]));
        sc[k] = out > h[k] && out > 0 ? h[k] / out : 1;
      }
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i <= n; i++) {
        const f = j * n1 + i;
        const q = qxN[f];
        if (q > 0 && i > 0) qxN[f] = q * sc[j * n + i - 1];
        else if (q < 0 && i < n) qxN[f] = q * sc[j * n + i];
      }
    }
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i < n; i++) {
        const f = j * n + i;
        const q = qzN[f];
        if (q > 0 && j > 0) qzN[f] = q * sc[(j - 1) * n + i];
        else if (q < 0 && j < n) qzN[f] = q * sc[j * n + i];
      }
    }

    // --- Continuity ---
    let inflow = 0;
    let outflow = 0;
    for (let i = 0; i < n; i++) {
      const q = qzN[i];
      if (q > 0) inflow += q;
      else outflow -= q;
    }
    for (let j = 0; j < n; j++) {
      const qW = qxN[j * n1];
      const qE = qxN[j * n1 + n];
      if (qW < 0) outflow -= qW;
      else inflow += qW;
      if (qE > 0) outflow += qE;
      else inflow -= qE;
    }
    this.boundaryInflow += inflow * dt * dx;
    this.boundaryOutflow += outflow * dt * dx;

    const maxH = this.maxH;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const fw = j * n1 + i;
        const fs = j * n + i;
        let hk = h[k] + ratio * (qxN[fw] - qxN[fw + 1] + qzN[fs] - qzN[fs + n]);
        if (hk < 0) hk = 0;
        h[k] = hk;
        if (hk > maxH[k]) maxH[k] = hk;
      }
    }

    qx.set(qxN);
    qz.set(qzN);
    this.time = tNext;
  }
}

/**
 * Initial still-water depth: cells below sea level that are hydraulically connected
 * to the offshore boundary are filled to η = 0; isolated depressions start dry.
 */
export function initialStillWater(n: number, bed: Float32Array, block: Float32Array): Float32Array {
  const h = new Float32Array(n * n);
  const visited = new Uint8Array(n * n);
  const stack: number[] = [];
  for (let i = 0; i < n; i++) {
    if (bed[i] < 0 && block[i] < 0.95) {
      stack.push(i);
      visited[i] = 1;
    }
  }
  while (stack.length) {
    const k = stack.pop() as number;
    h[k] = -bed[k];
    const i = k % n;
    const j = (k - i) / n;
    const nb = [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, j > 0 ? k - n : -1, j < n - 1 ? k + n : -1];
    for (const m of nb) {
      if (m >= 0 && !visited[m] && bed[m] < 0 && block[m] < 0.95) {
        visited[m] = 1;
        stack.push(m);
      }
    }
  }
  return h;
}
