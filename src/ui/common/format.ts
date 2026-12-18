export const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US');
export const fmt1 = (v: number) => v.toFixed(1);
export function fmtArea(m2: number): string {
  if (m2 >= 1e6) return `${(m2 / 1e6).toFixed(2)} km²`;
  return `${(m2 / 1e4).toFixed(1)} ha`;
}
export function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}
export function pctDiff(a: number, b: number): string {
  if (a === 0 && b === 0) return '0%';
  if (a === 0) return 'n/a';
  const d = ((b - a) / Math.abs(a)) * 100;
  return `${d > 0 ? '+' : ''}${d.toFixed(1)}%`;
}
