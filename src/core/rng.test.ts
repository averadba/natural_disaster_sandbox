import { describe, expect, it } from 'vitest';
import { Rng, hashString } from './rng';
import { Noise2D } from './noise';

describe('Rng', () => {
  it('is deterministic for a given seed', () => {
    const a = new Rng('seed-1');
    const b = new Rng('seed-1');
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
  it('differs for different seeds', () => {
    const a = new Rng('seed-1');
    const b = new Rng('seed-2');
    const sa = Array.from({ length: 10 }, () => a.next());
    const sb = Array.from({ length: 10 }, () => b.next());
    expect(sa).not.toEqual(sb);
  });
  it('produces values in [0,1) and integers in range', () => {
    const r = new Rng(42);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const k = r.int(3, 7);
      expect(k).toBeGreaterThanOrEqual(3);
      expect(k).toBeLessThanOrEqual(7);
    }
  });
  it('forks independent deterministic streams', () => {
    expect(new Rng('x').fork('a').next()).toBe(new Rng('x').fork('a').next());
    expect(new Rng('x').fork('a').next()).not.toBe(new Rng('x').fork('b').next());
  });
  it('hashes strings stably', () => {
    expect(hashString('terraforce')).toBe(hashString('terraforce'));
  });
});

describe('Noise2D', () => {
  it('is deterministic and bounded', () => {
    const a = new Noise2D('n');
    const b = new Noise2D('n');
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37;
      const y = i * 0.11;
      expect(a.noise2(x, y)).toBe(b.noise2(x, y));
      expect(Math.abs(a.fbm(x, y))).toBeLessThanOrEqual(1.5);
    }
  });
});
