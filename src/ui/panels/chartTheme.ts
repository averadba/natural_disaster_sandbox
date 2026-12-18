/** Chart palette (dark mode, validated reference categorical steps) and shared Recharts styling. */
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
/** Ordered damage-state colours (same as the 3D building status overlay); always shown with labels. */
export const DAMAGE_COLORS = ['#22c55e', '#eab308', '#f97316', '#ef4444', '#991b1b', '#52525b'];
export const AXIS = { stroke: '#2a3a58', tick: { fill: '#8a9bb8', fontSize: 10 }, tickLine: false } as const;
export const GRID = { stroke: '#1a2742', strokeDasharray: '0', vertical: false } as const;
export const TOOLTIP = {
  contentStyle: { background: '#0d172b', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, fontSize: 11, color: '#dbe4f0' },
  labelStyle: { color: '#8a9bb8' },
  cursor: { stroke: '#4b5d80', strokeWidth: 1 },
} as const;
