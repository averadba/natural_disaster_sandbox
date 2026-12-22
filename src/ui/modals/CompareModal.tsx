import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GitCompare, Trash2 } from 'lucide-react';
import { Modal } from '../common/Modal';
import { deleteRun, listRuns, type SavedRun } from '../../persistence/scenario';
import { fmtArea, fmtInt, pctDiff } from '../common/format';
import { AXIS, GRID, SERIES, TOOLTIP } from '../panels/chartTheme';
import type { SeriesPoint, SimMetrics, VolcanoMetrics } from '../../engine/analytics/metrics';

interface Row {
  label: string;
  get: (m: SimMetrics) => number;
  fmt: (v: number) => string;
  lowerIsBetter: boolean;
}

const volcanoRow = (label: string, get: (v: VolcanoMetrics) => number, fmt: (v: number) => string): Row => ({ label, get: (m) => (m.volcano ? get(m.volcano) : 0), fmt, lowerIsBetter: true });

/** Shown when either run is an eruption. */
const VOLCANO_ROWS: Row[] = [
  volcanoRow('Lava area', (v) => v.lavaArea, fmtArea),
  volcanoRow('Pyroclastic flow area', (v) => v.pdcArea, fmtArea),
  volcanoRow('Average ash on town', (v) => v.townAsh * 100, (v) => `${v.toFixed(1)} cm`),
];

const ROWS: Row[] = [
  { label: 'Peak flooded area', get: (m) => m.peakFloodedArea, fmt: fmtArea, lowerIsBetter: true },
  { label: 'Peak max depth', get: (m) => m.peakMaxDepth, fmt: (v) => `${v.toFixed(2)} m`, lowerIsBetter: true },
  { label: 'Peak inland reach', get: (m) => m.peakInland, fmt: (v) => `${fmtInt(v)} m`, lowerIsBetter: true },
  { label: 'Buildings affected', get: (m) => m.buildingsAffected, fmt: fmtInt, lowerIsBetter: true },
  { label: 'Buildings destroyed', get: (m) => m.buildingsDestroyed, fmt: fmtInt, lowerIsBetter: true },
  { label: 'Buildings undamaged', get: (m) => m.buildingsUndamaged, fmt: fmtInt, lowerIsBetter: false },
  { label: 'Vehicles displaced', get: (m) => m.vehiclesDisplaced, fmt: fmtInt, lowerIsBetter: true },
  { label: 'Trees uprooted', get: (m) => m.treesUprooted, fmt: fmtInt, lowerIsBetter: true },
  { label: 'Debris generated', get: (m) => m.debrisGenerated, fmt: fmtInt, lowerIsBetter: true },
];

const METRIC_OPTIONS: { key: keyof SeriesPoint; label: string; unit: string }[] = [
  { key: 'floodedArea', label: 'Flooded area', unit: 'ha' },
  { key: 'maxDepth', label: 'Max depth', unit: 'm' },
  { key: 'buildingsAffected', label: 'Buildings affected', unit: '' },
  { key: 'buildingsDestroyed', label: 'Buildings destroyed', unit: '' },
  { key: 'inland', label: 'Inland reach', unit: 'm' },
];
const VOLCANO_METRIC_OPTIONS: typeof METRIC_OPTIONS = [
  { key: 'lavaArea', label: 'Lava area', unit: 'ha' },
  { key: 'pdcArea', label: 'Pyroclastic flow area', unit: 'ha' },
  { key: 'townAsh', label: 'Average ash on town', unit: 'cm' },
];

export function CompareModal({ onClose }: { onClose: () => void }) {
  const [runs, setRuns] = useState<SavedRun[]>(() => listRuns());
  const [a, setA] = useState<string>(() => runs[1]?.id ?? runs[0]?.id ?? '');
  const [b, setB] = useState<string>(() => runs[0]?.id ?? '');
  const [metric, setMetric] = useState<keyof SeriesPoint>('floodedArea');
  const ra = runs.find((r) => r.id === a);
  const rb = runs.find((r) => r.id === b);

  const merged = useMemo(() => {
    if (!ra || !rb) return [];
    const map = new Map<number, Record<string, number>>();
    for (const p of ra.series) map.set(Math.round(p.t), { t: Math.round(p.t), A: p[metric] ?? 0 });
    for (const p of rb.series) map.set(Math.round(p.t), { ...(map.get(Math.round(p.t)) ?? { t: Math.round(p.t) }), B: p[metric] ?? 0 });
    return [...map.values()].sort((x, y) => x.t - y.t);
  }, [ra, rb, metric]);

  const diffs = ra && rb ? paramDiffs(ra, rb) : [];
  const metricOptions = ra?.summary.volcano || rb?.summary.volcano ? [...METRIC_OPTIONS, ...VOLCANO_METRIC_OPTIONS] : METRIC_OPTIONS;
  const mOpt = metricOptions.find((o) => o.key === metric);

  return (
    <Modal title="Scenario comparison" onClose={onClose} icon={<GitCompare size={16} className="text-accent-400" />} wide>
      {runs.length < 2 ? (
        <div className="space-y-2 py-6 text-center text-sm text-slate-400">
          <p>Save at least two runs to compare them.</p>
          <p className="text-xs">Run a simulation, then press <strong>Save run</strong> in the analytics panel. Change one variable (e.g. enable the seawall), run again, and save again.</p>
          {runs.length === 1 && <p className="text-xs text-slate-500">1 run saved: {runs[0].name}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {([['Baseline (A)', a, setA, SERIES[0]], ['Comparison (B)', b, setB, SERIES[1]]] as const).map(([label, val, set, color]) => (
              <div key={label} className="space-y-1">
                <label className="flex items-center gap-1.5 text-xs text-slate-300"><span className="h-2 w-2 rounded-full" style={{ background: color }} />{label}</label>
                <select className="input" value={val} onChange={(e) => set(e.target.value)}>
                  {runs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
            ))}
          </div>
          {ra && rb && (
            <>
              {diffs.length > 0 && (
                <div className="rounded-md bg-navy-950/60 px-3 py-2 text-[11px] text-slate-400">
                  <span className="text-slate-300">Differences in inputs:</span> {diffs.join(' · ')}
                </div>
              )}
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wide text-slate-500">
                    <th className="py-1">Metric</th><th className="py-1 text-right">A</th><th className="py-1 text-right">B</th><th className="py-1 text-right">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                  {[...(ra.summary.volcano || rb.summary.volcano ? VOLCANO_ROWS : []), ...ROWS].map((r) => {
                    const va = r.get(ra.summary);
                    const vb = r.get(rb.summary);
                    const better = vb === va ? null : (vb < va) === r.lowerIsBetter;
                    return (
                      <tr key={r.label}>
                        <td className="py-1.5 font-sans text-slate-300">{r.label}</td>
                        <td className="py-1.5 text-right">{r.fmt(va)}</td>
                        <td className="py-1.5 text-right">{r.fmt(vb)}</td>
                        <td className={`py-1.5 text-right ${better === null ? 'text-slate-500' : better ? 'text-emerald-300' : 'text-red-300'}`}>{pctDiff(va, vb)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs text-slate-300">Overlaid time series</span>
                  <select className="input w-48" value={metric} onChange={(e) => setMetric(e.target.value as keyof SeriesPoint)} aria-label="Time-series metric">
                    {metricOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </select>
                </div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={merged} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid {...GRID} />
                      <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${v}s`} />
                      <YAxis {...AXIS} />
                      <Tooltip {...TOOLTIP} formatter={(v, n) => [`${Number(v).toFixed(2)} ${mOpt?.unit ?? ''}`, n === 'A' ? 'Baseline (A)' : 'Comparison (B)']} labelFormatter={(l) => `t = ${l} s`} />
                      <Legend wrapperStyle={{ fontSize: 11 }} formatter={(v) => (v === 'A' ? 'Baseline (A)' : 'Comparison (B)')} />
                      <Line dataKey="A" stroke={SERIES[0]} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
                      <Line dataKey="B" stroke={SERIES[1]} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
          <div>
            <div className="label mb-1">Saved runs</div>
            <div className="divide-y divide-white/5 rounded-lg border border-white/10">
              {runs.map((r) => (
                <div key={r.id} className="flex items-center justify-between px-3 py-1.5 text-xs">
                  <span className="truncate text-slate-300">{r.name} <span className="text-slate-500">· sim v{r.scenario.simulationVersion} · seed {r.scenario.environment.seed}</span></span>
                  <button className="btn-icon" onClick={() => setRuns(deleteRun(r.id))} aria-label={`Delete run ${r.name}`}><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function paramDiffs(a: SavedRun, b: SavedRun): string[] {
  const out: string[] = [];
  if (a.scenario.disaster !== b.scenario.disaster) out.push(`disaster: ${a.scenario.disaster} → ${b.scenario.disaster}`);
  const cmp = (label: string, x: unknown, y: unknown) => {
    if (JSON.stringify(x) !== JSON.stringify(y)) out.push(`${label}: ${String(x)} → ${String(y)}`);
  };
  for (const k of Object.keys(a.scenario.environment) as (keyof typeof a.scenario.environment)[]) cmp(k, a.scenario.environment[k], b.scenario.environment[k]);
  // Different disasters have different parameters, so only like-for-like runs are compared.
  if (a.scenario.disaster === b.scenario.disaster) for (const k of Object.keys(a.scenario.params)) cmp(k, a.scenario.params[k], b.scenario.params[k]);
  cmp('grid', a.scenario.waterGrid, b.scenario.waterGrid);
  return out;
}
