/** CPU-side colormaps matching the GLSL turbo approximation (for overlay textures and legends). */
export function turbo(x: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, x));
  const r = 0.13572138 + t * (4.6153926 + t * (-42.66032258 + t * (132.13108234 + t * (-152.94239396 + t * 59.28637943))));
  const g = 0.09140261 + t * (2.19418839 + t * (4.84296658 + t * (-14.18503333 + t * (4.27729857 + t * 2.82956604))));
  const b = 0.1066733 + t * (12.64194608 + t * (-60.58204836 + t * (110.36276771 + t * (-89.90310912 + t * 27.34824973))));
  return [Math.min(1, Math.max(0, r)), Math.min(1, Math.max(0, g)), Math.min(1, Math.max(0, b))];
}

export function turboCss(x: number): string {
  const [r, g, b] = turbo(x);
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
}

/** Terrain elevation palette: deep blue → teal → green → tan → white. */
export function elevationColor(h: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [-40, [0.03, 0.1, 0.3]],
    [-5, [0.1, 0.45, 0.6]],
    [0, [0.85, 0.82, 0.6]],
    [5, [0.3, 0.6, 0.25]],
    [20, [0.55, 0.5, 0.3]],
    [45, [0.95, 0.95, 0.95]],
  ];
  if (h <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (h <= stops[i][0]) {
      const t = (h - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      const a = stops[i - 1][1];
      const b = stops[i][1];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  return stops[stops.length - 1][1];
}

/** Ash thickness (m) at the top of the ash overlay's scale. */
export const ASH_OVERLAY_MAX = 0.6;

export const ZONE_COLORS: [number, number, number][] = [
  [0.1, 0.3, 0.6],
  [0.94, 0.27, 0.27],
  [0.98, 0.57, 0.24],
  [0.98, 0.8, 0.2],
  [0.4, 0.75, 0.4],
];
