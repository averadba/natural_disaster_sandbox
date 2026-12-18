import { describe, expect, it } from 'vitest';
import { advanceDamage, buildingCapacity, damageState, DamageState, hydroIntensity } from './damageModel';

describe('damage model', () => {
  it('maps damage index to ordered states', () => {
    expect(damageState(0)).toBe(DamageState.Undamaged);
    expect(damageState(0.05)).toBe(DamageState.Minor);
    expect(damageState(0.2)).toBe(DamageState.Moderate);
    expect(damageState(0.4)).toBe(DamageState.Severe);
    expect(damageState(0.7)).toBe(DamageState.PartialCollapse);
    expect(damageState(0.9)).toBe(DamageState.Destroyed);
  });

  it('computes zero intensity for dry cells and grows with depth and speed', () => {
    expect(hydroIntensity(0, 5)).toBe(0);
    expect(hydroIntensity(2, 0)).toBeCloseTo(0.5 * 9.81 * 4);
    expect(hydroIntensity(2, 3)).toBeGreaterThan(hydroIntensity(2, 1));
  });

  it('does not damage under light flow', () => {
    const cap = buildingCapacity('reinforced-concrete', 'commercial', 20, 1, 1);
    let d = 0;
    for (let t = 0; t < 400; t++) d = advanceDamage(d, hydroIntensity(0.5, 1), cap, 0.25);
    expect(d).toBe(0);
  });

  it('progresses through states with sustained exposure rather than instantly', () => {
    const cap = buildingCapacity('wood', 'house', 6, 1, 1);
    const I = hydroIntensity(2.2, 2.5);
    let d = advanceDamage(0, I, cap, 0.25);
    expect(damageState(d)).toBeLessThan(DamageState.Severe);
    const seen = new Set<number>();
    for (let t = 0; t < 2000 && d < 1; t++) {
      d = advanceDamage(d, I, cap, 0.25);
      seen.add(damageState(d));
    }
    expect(seen.has(DamageState.Moderate)).toBe(true);
    expect(seen.has(DamageState.Destroyed)).toBe(true);
  });

  it('fails quickly under extreme overload', () => {
    const cap = buildingCapacity('masonry', 'residential', 10, 1, 1);
    const d = advanceDamage(0, cap * 3, cap, 0.25);
    expect(damageState(d)).toBe(DamageState.Destroyed);
  });

  it('ranks material capacity: concrete > steel > masonry > wood', () => {
    const c = (m: 'wood' | 'masonry' | 'steel' | 'reinforced-concrete') => buildingCapacity(m, 'commercial', 15, 1, 1);
    expect(c('reinforced-concrete')).toBeGreaterThan(c('steel'));
    expect(c('steel')).toBeGreaterThan(c('masonry'));
    expect(c('masonry')).toBeGreaterThan(c('wood'));
  });
});
