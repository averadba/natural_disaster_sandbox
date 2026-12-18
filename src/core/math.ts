/** Small numeric helpers shared by every engine. All functions are pure. */
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const sech2 = (x: number): number => {
  const c = Math.cosh(clamp(x, -30, 30));
  return 1 / (c * c);
};
export const degToRad = (d: number): number => (d * Math.PI) / 180;
export const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
