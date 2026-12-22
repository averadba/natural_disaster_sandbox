import { GRAVITY } from '../../core/units';
import type { Rng } from '../../core/rng';
import { LAVA_DENSITY } from './LavaFlow';

/** Values per bomb in `data`: x, y, z, radius. */
export const BOMB_STRIDE = 4;
const MAX_BOMBS = 160;
const AIR_DENSITY = 1.2;
const DRAG = 0.8;

export interface BombTarget {
  /** Top of whatever stands at (x, z): ground, lava or roof (m). */
  surface(x: number, z: number): number;
  impact(x: number, z: number, energy: number): void;
  half: number;
}

/** Ballistic blocks thrown from the vent: point masses under gravity and quadratic air drag. */
export class Bombs {
  readonly data = new Float32Array(MAX_BOMBS * BOMB_STRIDE);
  private readonly vel = new Float32Array(MAX_BOMBS * 3);
  private readonly rng: Rng;
  count = 0;
  landed = 0;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  launch(x: number, y: number, z: number, speed: number): void {
    // Draw first so the random sequence does not depend on whether there is room.
    const heading = this.rng.range(0, Math.PI * 2);
    const elevation = this.rng.range(0.75, 1.45);
    const s = speed * this.rng.range(0.45, 1);
    const radius = 0.2 + 1.1 * this.rng.next() ** 2;
    if (this.count >= MAX_BOMBS) return;
    const i = this.count++;
    this.data.set([x, y, z, radius], i * BOMB_STRIDE);
    this.vel.set([Math.cos(heading) * Math.cos(elevation) * s, Math.sin(elevation) * s, Math.sin(heading) * Math.cos(elevation) * s], i * 3);
  }

  step(dt: number, target: BombTarget): void {
    const d = this.data;
    const w = this.vel;
    for (let i = 0; i < this.count; ) {
      const o = i * BOMB_STRIDE;
      const p = i * 3;
      const r = d[o + 3];
      const speed = Math.hypot(w[p], w[p + 1], w[p + 2]);
      const drag = (3 * AIR_DENSITY * DRAG * speed) / (8 * LAVA_DENSITY * r);
      const keep = 1 / (1 + drag * dt);
      w[p] *= keep;
      w[p + 1] = (w[p + 1] - GRAVITY * dt) * keep;
      w[p + 2] *= keep;
      d[o] += w[p] * dt;
      d[o + 1] += w[p + 1] * dt;
      d[o + 2] += w[p + 2] * dt;
      const outside = Math.abs(d[o]) > target.half || Math.abs(d[o + 2]) > target.half;
      const down = w[p + 1] < 0 && !outside && d[o + 1] <= target.surface(d[o], d[o + 2]);
      if (!outside && !down) {
        i++;
        continue;
      }
      if (down) {
        this.landed++;
        const mass = LAVA_DENSITY * (4 / 3) * Math.PI * r ** 3;
        target.impact(d[o], d[o + 2], 0.5 * mass * (w[p] ** 2 + w[p + 1] ** 2 + w[p + 2] ** 2));
      }
      // Fill the gap with the last bomb.
      const last = --this.count;
      d.copyWithin(o, last * BOMB_STRIDE, (last + 1) * BOMB_STRIDE);
      w.copyWithin(p, last * 3, (last + 1) * 3);
    }
  }
}
