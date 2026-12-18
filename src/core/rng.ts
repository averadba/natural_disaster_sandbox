/**
 * Deterministic pseudo-random number generation. Every procedural system takes
 * an Rng (or a seed) so that a given seed string reproduces an environment exactly.
 */

/** FNV-1a 32-bit hash of a string. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32: fast, small-state 32-bit PRNG with good statistical quality for procedural content. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  private readonly gen: () => number;
  readonly seed: number;

  constructor(seed: number | string) {
    this.seed = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    this.gen = mulberry32(this.seed);
  }

  /** Uniform float in [0, 1). */
  next(): number {
    return this.gen();
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.gen();
  }
  /** Uniform integer in [min, max] (inclusive). */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }
  chance(p: number): boolean {
    return this.gen() < p;
  }
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick on empty array');
    return items[Math.floor(this.gen() * items.length)];
  }
  /** Derive an independent, deterministic sub-stream (e.g. one per subsystem). */
  fork(label: string): Rng {
    return new Rng((hashString(label) ^ Math.imul(this.seed, 0x9e3779b1)) >>> 0);
  }
}

/** Generates a short human-friendly random seed (non-deterministic, UI only). */
export function randomSeedString(): string {
  const words = ['coral', 'basalt', 'tide', 'reef', 'harbor', 'mangrove', 'atoll', 'delta', 'surge', 'lagoon', 'cobalt', 'pelican'];
  const w = words[Math.floor(Math.random() * words.length)];
  return `${w}-${Math.floor(Math.random() * 9000 + 1000)}`;
}
