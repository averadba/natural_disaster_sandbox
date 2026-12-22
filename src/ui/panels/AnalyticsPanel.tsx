import { useRef, useState, type ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, Building2, Car, CloudFog, CloudRain, Download, FileJson, Flame, Gauge, Image as ImageIcon, Layers, Mountain, Ruler, Save, Timer, Trees, Waves, Wind } from 'lucide-react';
import { useSim } from '../../state/simStore';
import { getDisasterModule } from '../../disasters/modules';
import { useConfig } from '../../state/configStore';
import { useSettings } from '../../state/settingsStore';
import { DAMAGE_STATE_LABELS } from '../../engine/damage/damageModel';
import { BUILDING_TYPES, MATERIALS } from '../../engine/environment/types';
import { createScenario, makeId, saveRun } from '../../persistence/scenario';
import { downloadText, saveSvgAsPNG, seriesToCSV, summaryJSON, timestamp } from '../../persistence/exporters';
import { fmtArea, fmtInt, fmtTime } from '../common/format';
import { AXIS, DAMAGE_COLORS, GRID, SERIES, TOOLTIP } from './chartTheme';

function Kpi({ label, value, sub, icon, tone }: { label: string; value: string; sub?: string; icon: ReactNode; tone?: 'danger' | 'warn' | 'ok' }) {
  const color = tone === 'danger' ? 'text-red-300' : tone === 'warn' ? 'text-amber-300' : tone === 'ok' ? 'text-emerald-300' : 'text-white';
  return (
    <div className="rounded-lg border border-white/5 bg-navy-950/50 px-2.5 py-2" data-testid={`kpi-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-500">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${color}`}>{value}</div>
      {sub && <div className="truncate text-[10px] text-slate-500">{sub}</div>}
    </div>
  );
}

function ChartCard({ title, children, height = 150 }: { title: string; children: ReactNode; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const exportPng = () => {
    const svg = ref.current?.querySelector('svg.recharts-surface') as SVGSVGElement | null;
    if (svg) void saveSvgAsPNG(svg, `terraforce-${title.toLowerCase().replace(/\W+/g, '-')}-${timestamp()}.png`);
  };
  return (
    <div className="rounded-lg border border-white/5 bg-navy-950/40 p-2.5">
      <div className="mb-1 flex items-center justify-between">
        <h4 className="text-[11px] font-semibold text-slate-300">{title}</h4>
        <button className="text-slate-500 hover:text-slate-200" onClick={exportPng} title="Export chart as PNG" aria-label={`Export ${title} chart as PNG`}>
          <ImageIcon size={12} />
        </button>
      </div>
      <div ref={ref} style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {children as React.ReactElement}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

const HAZARDS = [['lava', 'Lava'], ['pyroclastic', 'Pyroclastic flow'], ['ash', 'Ash load'], ['bombs', 'Bombs'], ['fire', 'Fire']] as const;
const TYPE_LABELS: Record<string, string> = { highrise: 'High-rise', commercial: 'Commercial', residential: 'Apartments', house: 'House', industrial: 'Industrial', community: 'Community' };
const MATERIAL_LABELS: Record<string, string> = { wood: 'Wood', masonry: 'Masonry', steel: 'Steel', 'reinforced-concrete': 'R. concrete' };

function stateRows(matrix: number[][], names: readonly string[], labels: Record<string, string>) {
  return matrix
    .map((row, i) => {
      const r: Record<string, number | string> = { name: labels[names[i]] ?? names[i] };
      DAMAGE_STATE_LABELS.forEach((l, s) => (r[l] = row[s]));
      return { r, total: row.reduce((a, b) => a + b, 0) };
    })
    .filter((x) => x.total > 0)
    .map((x) => x.r);
}

export function AnalyticsPanel() {
  const metrics = useSim((s) => s.metrics);
  const series = useSim((s) => s.series);
  const time = useSim((s) => s.time);
  const status = useSim((s) => s.status);
  const pushToast = useSim((s) => s.pushToast);
  const [selectedTab, setTab] = useState<'storm' | 'eruption' | 'flood' | 'damage' | 'zones'>('flood');
  const m = metrics;
  const storm = m?.storm;
  const volcano = m?.volcano;
  // Eruptions only involve water when there is a mudflow.
  const water = !volcano || volcano.laharActive;
  const tabs = [...(storm ? [['storm', 'Storm'] as const] : []), ...(volcano ? [['eruption', 'Eruption'] as const] : []), ...(water ? [['flood', volcano ? 'Mudflow' : 'Flooding'] as const] : []), ['damage', 'Damage'] as const, ['zones', 'Zones'] as const];
  const tab = tabs.some(([id]) => id === selectedTab) ? selectedTab : volcano ? 'eruption' : 'flood';

  const scenario = () => {
    const { disaster, environment, params } = useConfig.getState();
    return createScenario(`Run ${new Date().toLocaleString()}`, disaster, environment, params, useSettings.getState().graphics.waterGrid);
  };

  const saveForCompare = () => {
    if (!m || series.length === 0) return;
    const sc = scenario();
    const label = `${sc.environment.type} · ${getDisasterModule(sc.disaster).summarize(sc.params)}${sc.environment.barriers ? ` · wall ${sc.environment.barrierHeight}m` : ''} · t=${Math.round(m.time)}s`;
    saveRun({ id: makeId(), name: label, savedAt: new Date().toISOString(), scenario: sc, summary: m, series });
    pushToast('Run saved for comparison (Compare menu)', 'success');
  };

  const distData = m ? DAMAGE_STATE_LABELS.map((l, i) => ({ name: l, count: m.damageStates[i] })) : [];
  const typeData = m ? stateRows(m.damageByType, BUILDING_TYPES, TYPE_LABELS) : [];
  const matData = m ? stateRows(m.damageByMaterial, MATERIALS, MATERIAL_LABELS) : [];
  const hazardData = volcano ? HAZARDS.map(([key, name]) => ({ name, count: volcano.damagedBy[key] })) : [];
  const zoneData = m ? m.zones.slice(1).map((z) => ({ name: z.name.replace(/ \(.*\)/, ''), flooded: Number(z.floodedPct.toFixed(1)), damaged: z.buildings ? Number(((100 * z.buildingsDamaged) / z.buildings).toFixed(1)) : 0 })) : [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Activity size={15} className="text-accent-400" /> Impact analytics
        </h2>
        <span className={`chip ${status === 'running' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/5 text-slate-400'}`}>{status === 'running' ? 'Live' : status}</span>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        <div className="grid grid-cols-2 gap-1.5 min-[2400px]:grid-cols-4" data-testid="kpi-grid">
          <Kpi label="Elapsed" value={fmtTime(time)} sub="simulated time" icon={<Timer size={10} />} />
          {storm && (
            <>
              <Kpi label="Wind gust" value={`${storm.gust.toFixed(0)} m/s`} sub={`sustained ${storm.windSpeed.toFixed(0)} · peak gust ${storm.peakGust.toFixed(0)}`} icon={<Wind size={10} />} tone={storm.gust >= 33 ? 'warn' : undefined} />
              <Kpi label="Sea level" value={`${storm.seaLevel >= 0 ? '+' : '−'}${Math.abs(storm.seaLevel).toFixed(1)} m`} sub={`peak +${storm.peakSeaLevel.toFixed(1)} m`} icon={<Waves size={10} />} tone={storm.seaLevel > 1.5 ? 'warn' : undefined} />
              <Kpi label="Rainfall" value={`${fmtInt(storm.rainTotal)} mm`} sub={`now ${storm.rainRate.toFixed(0)} mm/h`} icon={<CloudRain size={10} />} />
              <Kpi label="Wind damaged" value={fmtInt(storm.buildingsWindDamaged)} sub="buildings" icon={<Building2 size={10} />} tone={storm.buildingsWindDamaged > 0 ? 'warn' : undefined} />
            </>
          )}
          {volcano && (
            <>
              <Kpi label="Ash column" value={`${volcano.columnHeight.toFixed(1)} km`} sub={`${fmtInt(volcano.magmaFlux)} m³/s of magma`} icon={<Mountain size={10} />} tone={volcano.columnHeight >= 10 ? 'warn' : undefined} />
              <Kpi label="Ash on town" value={`${(volcano.townAsh * 100).toFixed(1)} cm`} sub="average thickness" icon={<CloudFog size={10} />} tone={volcano.townAsh > 0.1 ? 'warn' : undefined} />
              <Kpi label="Lava area" value={fmtArea(volcano.lavaArea)} sub={`${(volcano.lavaVolume / 1e6).toFixed(2)} million m³`} icon={<Flame size={10} />} tone={volcano.lavaArea > 0 ? 'warn' : undefined} />
              <Kpi label="Pyroclastic area" value={fmtArea(volcano.pdcArea)} sub={`top speed ${volcano.pdcPeakSpeed.toFixed(0)} m/s`} icon={<Flame size={10} />} tone={volcano.pdcArea > 0 ? 'danger' : undefined} />
              <Kpi label="Bombs landed" value={fmtInt(volcano.bombsLanded)} sub={`${fmtInt(volcano.bombHits)} hit buildings`} icon={<Mountain size={10} />} />
              <Kpi label="On fire" value={fmtInt(volcano.buildingsBurning)} sub="buildings now" icon={<Flame size={10} />} tone={volcano.buildingsBurning > 0 ? 'danger' : undefined} />
            </>
          )}
          {water && <>
          <Kpi label="Flooded area" value={m ? fmtArea(m.floodedArea) : '—'} sub={m ? `peak ${fmtArea(m.peakFloodedArea)}` : undefined} icon={<Waves size={10} />} tone={m && m.floodedArea > 0 ? 'warn' : undefined} />
          <Kpi label="Terrain inundated" value={m ? `${m.floodedPct.toFixed(1)}%` : '—'} sub="of land area" icon={<Layers size={10} />} />
          <Kpi label="Max water depth" value={m ? `${m.maxDepth.toFixed(2)} m` : '—'} sub={m ? `peak ${m.peakMaxDepth.toFixed(1)} m` : undefined} icon={<Ruler size={10} />} />
          <Kpi label="Avg flood depth" value={m ? `${m.avgDepth.toFixed(2)} m` : '—'} sub="flooded land only" icon={<Ruler size={10} />} />
          {!volcano && <Kpi label="Max inland reach" value={m ? `${fmtInt(m.maxInland)} m` : '—'} sub={m ? `peak ${fmtInt(m.peakInland)} m` : undefined} icon={<Gauge size={10} />} />}
          </>}
          <Kpi label="Buildings affected" value={m ? fmtInt(m.buildingsAffected) : '—'} sub={m ? `of ${fmtInt(m.buildingsTotal)}` : undefined} icon={<Building2 size={10} />} tone={m && m.buildingsAffected > 0 ? 'warn' : undefined} />
          <Kpi label="Buildings destroyed" value={m ? fmtInt(m.buildingsDestroyed) : '—'} icon={<Building2 size={10} />} tone={m && m.buildingsDestroyed > 0 ? 'danger' : undefined} />
          <Kpi label="Undamaged" value={m ? fmtInt(m.buildingsUndamaged) : '—'} sub="buildings" icon={<Building2 size={10} />} tone="ok" />
          <Kpi label="Vehicles displaced" value={m ? fmtInt(m.vehiclesDisplaced) : '—'} sub={m ? `of ${fmtInt(m.vehiclesTotal)}` : undefined} icon={<Car size={10} />} />
          <Kpi label="Trees affected" value={m ? fmtInt(m.treesAffected) : '—'} sub={m ? `${fmtInt(m.treesUprooted)} uprooted${volcano ? ` · ${fmtInt(volcano.treesBurned)} burned` : ''}` : undefined} icon={<Trees size={10} />} />
          <Kpi label="Debris generated" value={m ? fmtInt(m.debrisGenerated) : '—'} sub={m ? `${fmtInt(m.debrisActive)} simulated` : undefined} icon={<Layers size={10} />} />
        </div>

        <div className="flex rounded-md bg-navy-950/70 p-0.5 text-[11px]" role="tablist" aria-label="Chart group">
          {tabs.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 rounded px-2 py-1 ${tab === id ? 'bg-accent-400/20 text-accent-300' : 'text-slate-400 hover:text-slate-200'}`}>
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-2 min-[2400px]:grid-cols-2">
          {tab === 'storm' && (
            <>
              <ChartCard title="Wind speed (m/s)">
                <LineChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v, n) => [`${Number(v).toFixed(1)} m/s`, n === 'gust' ? 'Gust' : 'Sustained']} labelFormatter={(l) => `t = ${l} s`} />
                  <Legend wrapperStyle={{ fontSize: 10 }} formatter={(v) => (v === 'gust' ? 'Gust' : 'Sustained')} />
                  <Line type="monotone" dataKey="gust" stroke={SERIES[1]} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="windSpeed" stroke={SERIES[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ChartCard>
              <ChartCard title="Sea level: surge + tide (m)">
                <LineChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${Number(v).toFixed(2)} m`, 'Sea level']} labelFormatter={(l) => `t = ${l} s`} />
                  <Line type="monotone" dataKey="seaLevel" stroke={SERIES[2]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ChartCard>
              <ChartCard title="Accumulated rainfall (mm)">
                <AreaChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${fmtInt(Number(v))} mm`, 'Rainfall']} labelFormatter={(l) => `t = ${l} s`} />
                  <Area type="monotone" dataKey="rainTotal" stroke={SERIES[0]} strokeWidth={2} fill={SERIES[0]} fillOpacity={0.18} isAnimationActive={false} dot={false} />
                </AreaChart>
              </ChartCard>
            </>
          )}
          {tab === 'eruption' && volcano && (
            <>
              <ChartCard title="Area covered (ha)">
                <LineChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v, n) => [`${Number(v).toFixed(1)} ha`, n === 'lavaArea' ? 'Lava' : 'Pyroclastic flows']} labelFormatter={(l) => `t = ${l} s`} />
                  <Legend wrapperStyle={{ fontSize: 10 }} formatter={(v) => (v === 'lavaArea' ? 'Lava' : 'Pyroclastic flows')} />
                  <Line type="monotone" dataKey="lavaArea" stroke={SERIES[1]} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="pdcArea" stroke={SERIES[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ChartCard>
              <ChartCard title="Ash column height (km)">
                <LineChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${Number(v).toFixed(1)} km`, 'Column height']} labelFormatter={(l) => `t = ${l} s`} />
                  <Line type="monotone" dataKey="columnHeight" stroke={SERIES[6]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ChartCard>
              <ChartCard title="Average ash on the town (cm)">
                <AreaChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${Number(v).toFixed(1)} cm`, 'Ash']} labelFormatter={(l) => `t = ${l} s`} />
                  <Area type="monotone" dataKey="townAsh" stroke={SERIES[2]} strokeWidth={2} fill={SERIES[2]} fillOpacity={0.18} isAnimationActive={false} dot={false} />
                </AreaChart>
              </ChartCard>
              <ChartCard title="Buildings damaged by each hazard">
                <BarChart data={hazardData} layout="vertical" margin={{ top: 2, right: 8, left: 8, bottom: 0 }}>
                  <CartesianGrid {...GRID} horizontal={false} vertical />
                  <XAxis type="number" {...AXIS} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" {...AXIS} width={90} interval={0} />
                  <Tooltip {...TOOLTIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v) => [fmtInt(Number(v)), 'Buildings']} />
                  <Bar dataKey="count" fill={SERIES[1]} radius={[0, 4, 4, 0]} isAnimationActive={false} />
                </BarChart>
              </ChartCard>
            </>
          )}
          {tab === 'flood' && (
            <>
              <ChartCard title="Flooded area over time (ha)">
                <AreaChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${Number(v).toFixed(2)} ha`, 'Flooded area']} labelFormatter={(l) => `t = ${l} s`} />
                  <Area type="monotone" dataKey="floodedArea" stroke={SERIES[0]} strokeWidth={2} fill={SERIES[0]} fillOpacity={0.18} isAnimationActive={false} dot={false} />
                </AreaChart>
              </ChartCard>
              <ChartCard title="Maximum water depth over land (m)">
                <LineChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${Number(v).toFixed(2)} m`, 'Max depth']} labelFormatter={(l) => `t = ${l} s`} />
                  <Line type="monotone" dataKey="maxDepth" stroke={SERIES[2]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ChartCard>
              <ChartCard title="Water velocity over land (m/s)">
                <LineChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v, n) => [`${Number(v).toFixed(2)} m/s`, n === 'maxVelocity' ? 'Max' : 'Mean']} labelFormatter={(l) => `t = ${l} s`} />
                  <Legend wrapperStyle={{ fontSize: 10, color: '#8a9bb8' }} formatter={(v) => (v === 'maxVelocity' ? 'Max' : 'Mean')} />
                  <Line type="monotone" dataKey="maxVelocity" stroke={SERIES[1]} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="meanVelocity" stroke={SERIES[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ChartCard>
            </>
          )}
          {tab === 'damage' && (
            <>
              <ChartCard title="Structural damage distribution">
                <BarChart data={distData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="name" {...AXIS} interval={0} tick={{ fill: '#8a9bb8', fontSize: 8 }} />
                  <YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...TOOLTIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v) => [fmtInt(Number(v)), 'Buildings']} />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {distData.map((_, i) => (
                      <Cell key={i} fill={DAMAGE_COLORS[i]} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartCard>
              <ChartCard title="Buildings affected over time">
                <LineChart data={series} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} tickFormatter={(v: number) => `${Math.round(v)}s`} />
                  <YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...TOOLTIP} formatter={(v, n) => [fmtInt(Number(v)), n === 'buildingsAffected' ? 'Affected' : 'Destroyed']} labelFormatter={(l) => `t = ${l} s`} />
                  <Legend wrapperStyle={{ fontSize: 10 }} formatter={(v) => (v === 'buildingsAffected' ? 'Affected' : 'Destroyed')} />
                  <Line type="stepAfter" dataKey="buildingsAffected" stroke={SERIES[3]} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="stepAfter" dataKey="buildingsDestroyed" stroke={SERIES[7]} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ChartCard>
              <StackedDamage title="Damage by building type" data={typeData} />
              <StackedDamage title="Damage by construction material" data={matData} />
            </>
          )}
          {tab === 'zones' && (
            <ChartCard title="Environmental impact by zone (%)" height={190}>
              <BarChart data={zoneData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }} barGap={2}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="name" {...AXIS} interval={0} tick={{ fill: '#8a9bb8', fontSize: 9 }} />
                <YAxis {...AXIS} domain={[0, 100]} />
                <Tooltip {...TOOLTIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v, n) => [`${v}%`, n === 'flooded' ? 'Land flooded' : 'Buildings damaged']} />
                <Legend wrapperStyle={{ fontSize: 10 }} formatter={(v) => (v === 'flooded' ? 'Land flooded' : 'Buildings damaged')} />
                <Bar dataKey="flooded" fill={SERIES[0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="damaged" fill={SERIES[1]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartCard>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <button className="btn" disabled={series.length === 0} onClick={() => downloadText(seriesToCSV(series), `terraforce-analytics-${timestamp()}.csv`, 'text/csv')}>
            <Download size={12} /> CSV
          </button>
          <button className="btn" disabled={!m} onClick={() => downloadText(summaryJSON(scenario(), m, series), `terraforce-summary-${timestamp()}.json`)}>
            <FileJson size={12} /> Summary
          </button>
          <button className="btn" disabled={!m || series.length === 0} onClick={saveForCompare} title="Save this run's results for scenario comparison">
            <Save size={12} /> Save run
          </button>
        </div>
        <p className="text-[10px] leading-relaxed text-slate-500">All figures are computed from the live simulation state (grid cells with depth &gt; 0.1 m count as flooded). They are illustrative model outputs, not predictions.</p>
      </div>
    </div>
  );
}

function StackedDamage({ title, data }: { title: string; data: Record<string, number | string>[] }) {
  return (
    <ChartCard title={title} height={170}>
      <BarChart data={data} layout="vertical" margin={{ top: 2, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid {...GRID} horizontal={false} vertical />
        <XAxis type="number" {...AXIS} allowDecimals={false} />
        <YAxis type="category" dataKey="name" {...AXIS} width={70} />
        <Tooltip {...TOOLTIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
        <Legend wrapperStyle={{ fontSize: 9 }} iconSize={8} />
        {DAMAGE_STATE_LABELS.map((l, i) => (
          <Bar key={l} dataKey={l} stackId="s" fill={DAMAGE_COLORS[i]} stroke="#0a1222" strokeWidth={1} isAnimationActive={false} />
        ))}
      </BarChart>
    </ChartCard>
  );
}
