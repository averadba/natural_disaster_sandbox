/**
 * Floating/displaced objects (building fragments, vehicles, uprooted trees, containers).
 *
 * Kinematic approximation (no rigid-body solver yet): each object's horizontal velocity
 * relaxes toward the local water velocity with a drag time-scale; it rides the water
 * surface when afloat and grounds when depth falls below its draft. Collisions with
 * intact (solid) building cells reflect the object and transfer impact damage.
 */
export const FLOATING_STRIDE = 8; // x, y, z, yaw, tilt, kind, ref, size

export const FloatKind = {
  Fragment: 0,
  Vehicle: 1,
  Tree: 2,
  Container: 3,
} as const;
export type FloatKind = (typeof FloatKind)[keyof typeof FloatKind];

export interface FlowSampler {
  depth(x: number, z: number): number;
  eta(x: number, z: number): number;
  bed(x: number, z: number): number;
  velocity(x: number, z: number, out: { u: number; v: number }): void;
  /** Building index of a solid obstacle at (x,z), or -1. */
  obstacle(x: number, z: number): number;
  half: number;
}

export interface ImpactCallback {
  (buildingIndex: number, kind: FloatKind, speed: number, size: number): void;
}

const DRAFT: Record<FloatKind, number> = { 0: 0.35, 1: 0.55, 2: 0.4, 3: 1.2 };
const DRAG_TAU: Record<FloatKind, number> = { 0: 2.5, 1: 4, 2: 3, 3: 8 };

export class FloatingObjects {
  readonly limit: number;
  readonly data: Float32Array;
  private readonly vel: Float32Array;
  private readonly spin: Float32Array;
  count = 0;
  /** Logical number of debris objects generated (including those not simulated due to the limit). */
  generated = 0;
  private recycle = 0;
  private seed = 12345;
  private readonly tmp = { u: 0, v: 0 };

  constructor(limit: number) {
    this.limit = Math.max(0, Math.floor(limit));
    this.data = new Float32Array(this.limit * FLOATING_STRIDE);
    this.vel = new Float32Array(this.limit * 2);
    this.spin = new Float32Array(this.limit);
  }

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Adds an object; when full, recycles the oldest fragment slot for important kinds. */
  add(kind: FloatKind, ref: number, x: number, z: number, y: number, size: number, yaw = 0, vx = 0, vz = 0): boolean {
    this.generated++;
    let slot = -1;
    if (this.count < this.limit) slot = this.count++;
    else if (kind !== FloatKind.Fragment && this.limit > 0) {
      for (let tries = 0; tries < this.limit; tries++) {
        const s = (this.recycle + tries) % this.limit;
        if (this.data[s * FLOATING_STRIDE + 5] === FloatKind.Fragment) {
          slot = s;
          this.recycle = s + 1;
          break;
        }
      }
    }
    if (slot < 0) return false;
    const o = slot * FLOATING_STRIDE;
    this.data[o] = x;
    this.data[o + 1] = y;
    this.data[o + 2] = z;
    this.data[o + 3] = yaw;
    this.data[o + 4] = 0;
    this.data[o + 5] = kind;
    this.data[o + 6] = ref;
    this.data[o + 7] = size;
    this.vel[slot * 2] = vx;
    this.vel[slot * 2 + 1] = vz;
    this.spin[slot] = (this.rand() - 0.5) * 1.5;
    return true;
  }

  update(dt: number, s: FlowSampler, onImpact?: ImpactCallback): void {
    const d = this.data;
    const flow = this.tmp;
    const lim = s.half - 2;
    for (let i = 0; i < this.count; i++) {
      const o = i * FLOATING_STRIDE;
      const kind = d[o + 5] as FloatKind;
      let x = d[o];
      let z = d[o + 2];
      let vx = this.vel[i * 2];
      let vz = this.vel[i * 2 + 1];
      const depth = s.depth(x, z);
      const draft = DRAFT[kind] * (kind === FloatKind.Fragment ? Math.min(1.5, d[o + 7] / 2) : 1);
      const afloat = depth > draft;
      if (afloat) {
        s.velocity(x, z, flow);
        const a = Math.min(1, dt / DRAG_TAU[kind]);
        vx += (flow.u - vx) * a;
        vz += (flow.v - vz) * a;
      } else {
        const damp = Math.exp(-4 * dt);
        vx *= damp;
        vz *= damp;
      }
      const nx = x + vx * dt;
      const nz = z + vz * dt;
      const hit = s.obstacle(nx, nz);
      if (hit >= 0) {
        const speed = Math.hypot(vx, vz);
        if (onImpact && speed > 1.5) onImpact(hit, kind, speed, d[o + 7]);
        // Reflect off the obstacle with energy loss.
        if (s.obstacle(nx, z) >= 0) vx = -vx * 0.3;
        if (s.obstacle(x, nz) >= 0) vz = -vz * 0.3;
        this.spin[i] += (this.rand() - 0.5) * 2;
      } else {
        x = nx;
        z = nz;
      }
      if (x < -lim) { x = -lim; vx = 0; }
      if (x > lim) { x = lim; vx = 0; }
      if (z < -lim) { z = -lim; vz = 0; }
      if (z > lim) { z = lim; vz = 0; }
      const spinDecay = afloat ? Math.exp(-0.3 * dt) : Math.exp(-3 * dt);
      this.spin[i] *= spinDecay;
      d[o] = x;
      d[o + 2] = z;
      d[o + 3] += this.spin[i] * dt;
      const targetY = afloat ? s.eta(x, z) - draft * 0.4 : s.bed(x, z) + 0.05;
      d[o + 1] += (targetY - d[o + 1]) * Math.min(1, dt * 3);
      d[o + 4] = afloat ? 0.15 * Math.sin(d[o + 3] * 3 + i) : d[o + 4] * 0.98;
      this.vel[i * 2] = vx;
      this.vel[i * 2 + 1] = vz;
    }
  }

  clear(): void {
    this.count = 0;
    this.generated = 0;
  }
}
