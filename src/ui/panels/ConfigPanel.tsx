import { Building2, Dices, Flame, Lock, Mountain, RefreshCw, SlidersHorizontal, Sparkles, Timer, Waves, Wind } from 'lucide-react';
import { getDisasterModule } from '../../disasters/modules';
import type { HurricaneParams } from '../../disasters/hurricane/params';
import { Storm, stormCategory } from '../../disasters/hurricane/storm';
import type { ParamDef, ParamValues } from '../../disasters/types';
import { Eruption, LAVA_TIME_SCALE } from '../../disasters/volcano/eruption';
import type { VolcanoParams } from '../../disasters/volcano/params';
import { eruptionRate } from '../../engine/volcanic/ashfall';
import { useConfig } from '../../state/configStore';
import { useSim } from '../../state/simStore';
import { controller } from '../../simulation/controller';
import { GRAVITY } from '../../core/units';
import { IllustrativeBadge, Section, Select, Slider, Toggle } from '../common/controls';

function ParamControl({ def, disabled }: { def: ParamDef; disabled: boolean }) {
  const params = useConfig((s) => s.params);
  const env = useConfig((s) => s.environment);
  const setParam = useConfig((s) => s.setParam);
  const setEnvironment = useConfig((s) => s.setEnvironment);
  const disaster = useConfig((s) => s.disaster);
  const src = def.target === 'params' ? params : (env as unknown as Record<string, unknown>);
  const value = src[def.key];
  const set = (v: unknown) => {
    if (def.target === 'params') setParam(def.key, Number(v));
    else setEnvironment({ [def.key]: v });
  };
  if (def.kind === 'number') {
    let max = def.max ?? 1;
    if (def.key === 'waveHeight') max = Math.min(max, Math.floor((disaster === 'tsunami' ? 0.6 : 0.4) * env.waterDepth * 2) / 2);
    if (def.key === 'barrierHeight' && !env.barriers) return null;
    return <Slider label={def.label} value={Number(value)} min={def.min ?? 0} max={max} step={def.step ?? 1} unit={def.unit} help={def.help} disabled={disabled} badge={def.illustrative ? <IllustrativeBadge /> : undefined} onChange={set} />;
  }
  if (def.kind === 'boolean') return <Toggle label={def.label} checked={Boolean(value)} onChange={set} disabled={disabled} help={def.help} />;
  if (def.kind === 'select' && def.options) return <Select label={def.label} value={String(value)} options={def.options} onChange={set} disabled={disabled} />;
  return null;
}

/** Quantities derived from the storm settings. */
function StormFacts({ params }: { params: ParamValues }) {
  const storm = new Storm(params as HurricaneParams);
  const b = (text: string) => <span className="text-accent-300">{text}</span>;
  return (
    <div className="rounded-md bg-navy-950/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400" data-testid="storm-facts">
      {b(stormCategory(params.maxWind))} · central pressure about {b(`${Math.round(1013 - storm.pressureDeficit / 100)} hPa`)} · the run compresses {b(`${storm.representedHours.toFixed(0)} h`)} of storm (1 s ≈ {b(`${(storm.timeCompression / 60).toFixed(1)} min`)})
    </div>
  );
}

/** Quantities derived from the eruption settings. */
function EruptionFacts({ params }: { params: ParamValues }) {
  const b = (text: string) => <span className="text-accent-300">{text}</span>;
  const flux = eruptionRate(params.plumeHeight);
  const times = new Eruption(params as VolcanoParams).pdcTimes;
  return (
    <div className="rounded-md bg-navy-950/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400" data-testid="eruption-facts">
      Peak magma output about {b(`${flux >= 100 ? (Math.round(flux / 10) * 10).toLocaleString('en-US') : flux.toFixed(1)} m³/s`)}
      {params.effusionRate > 0 && <> · the run shows {b(`${((params.duration * LAVA_TIME_SCALE) / 3600).toFixed(0)} h`)} of lava flow (1 s = 1 min)</>}
      {times.length > 0 && <> · pyroclastic flows at {b(times.map((t) => `${Math.round(t)}s`).join(', '))}</>}
    </div>
  );
}

export function ConfigPanel() {
  const disaster = useConfig((s) => s.disaster);
  const mod = getDisasterModule(disaster);
  const advanced = useConfig((s) => s.advanced);
  const setAdvanced = useConfig((s) => s.setAdvanced);
  const presetId = useConfig((s) => s.presetId);
  const applyPreset = useConfig((s) => s.applyPreset);
  const env = useConfig((s) => s.environment);
  const params = useConfig((s) => s.params);
  const setEnvironment = useConfig((s) => s.setEnvironment);
  const randomizeSeed = useConfig((s) => s.randomizeSeed);
  const status = useSim((s) => s.status);
  const markers = useSim((s) => s.markers);
  const locked = status === 'running' || status === 'paused';
  const defs = mod.paramDefs.filter((d) => d.key !== 'seed' && (advanced || !d.advanced));
  const group = (g: ParamDef['group']) => defs.filter((d) => d.group === g);
  const celerity = Math.sqrt(GRAVITY * (params.speedFactor ?? 1) ** 2 * env.waterDepth);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <SlidersHorizontal size={15} className="text-accent-400" /> Simulation setup
        </h2>
        <div className="flex rounded-md bg-navy-950/70 p-0.5 text-[11px]" role="tablist" aria-label="Configuration mode">
          {(['Basic', 'Advanced'] as const).map((m) => (
            <button key={m} role="tab" aria-selected={advanced === (m === 'Advanced')} onClick={() => setAdvanced(m === 'Advanced')} className={`rounded px-2 py-0.5 ${advanced === (m === 'Advanced') ? 'bg-accent-400/20 text-accent-300' : 'text-slate-400 hover:text-slate-200'}`}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {locked && (
          <div className="mx-4 mt-3 flex items-start gap-2 rounded-md border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-200">
            <Lock size={12} className="mt-0.5 shrink-0" /> Settings are locked while a run is in progress. Restart or reset to apply changes.
          </div>
        )}
        <Section title={disaster === 'tsunami' ? 'Presets' : 'Scenarios'} icon={<Sparkles size={12} />}>
          <div className="grid grid-cols-2 gap-1.5">
            {mod.presets.map((p) => (
              <button key={p.id} disabled={locked} onClick={() => applyPreset(p.id)} title={p.description} className={`rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors disabled:opacity-40 ${presetId === p.id ? 'border-accent-400/60 bg-accent-400/10 text-accent-200' : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'}`}>
                <div className="font-semibold">{p.name}</div>
                <div className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-slate-500">{p.description}</div>
              </button>
            ))}
          </div>
        </Section>
        {disaster === 'hurricane' && (
          <Section title="Storm" icon={<Wind size={12} />}>
            {group('storm').map((d) => <ParamControl key={d.key} def={d} disabled={locked} />)}
            <StormFacts params={params} />
          </Section>
        )}
        {disaster === 'volcano' && (
          <>
            <Section title="Eruption" icon={<Mountain size={12} />}>
              {group('eruption').map((d) => <ParamControl key={d.key} def={d} disabled={locked} />)}
              <EruptionFacts params={params} />
            </Section>
            <Section title="Lava & flows" icon={<Flame size={12} />}>
              {group('flow').map((d) => <ParamControl key={d.key} def={d} disabled={locked} />)}
            </Section>
          </>
        )}
        <Section title={mod.waveGroupTitle} icon={disaster === 'volcano' ? <Timer size={12} /> : <Waves size={12} />}>
          {group('wave').map((d) => <ParamControl key={d.key} def={d} disabled={locked} />)}
          {disaster === 'tsunami' && <div className="rounded-md bg-navy-950/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
            Offshore wave speed √(g·h) ≈ <span className="text-accent-300">{celerity.toFixed(1)} m/s</span>
            {markers.length > 0 && (
              <>
                {' '}· crests enter at <span className="text-accent-300">{markers.map((m) => `${Math.round(m.time)}s`).join(', ')}</span>
              </>
            )}
          </div>}
          {group('simulation').map((d) => <ParamControl key={d.key} def={d} disabled={locked} />)}
        </Section>
        <Section title="Environment" icon={<Mountain size={12} />}>
          <div className="space-y-1">
            <label className="text-xs text-slate-300" htmlFor="seed-input">Random seed</label>
            <div className="flex gap-1.5">
              <input id="seed-input" className="input font-mono" value={env.seed} disabled={locked} maxLength={64} onChange={(e) => setEnvironment({ seed: e.target.value })} />
              <button className="btn-icon shrink-0" disabled={locked} onClick={randomizeSeed} aria-label="Random seed" title="Random seed">
                <Dices size={15} />
              </button>
              <button className="btn-icon shrink-0" disabled={locked} onClick={() => void controller.resetEnvironment()} aria-label="Regenerate environment" title="Regenerate environment">
                <RefreshCw size={15} />
              </button>
            </div>
          </div>
          {group('environment').map((d) => <ParamControl key={d.key} def={d} disabled={locked} />)}
        </Section>
        <Section title="Structures & barriers" icon={<Building2 size={12} />}>
          {group('structure').map((d) => <ParamControl key={d.key} def={d} disabled={locked} />)}
        </Section>
        <p className="px-4 py-4 text-[10px] leading-relaxed text-slate-500">
          Values marked <IllustrativeBadge /> are illustrative rather than scientifically calibrated. Wave height is capped relative to offshore depth to keep the solver stable. See Help → Simulation model.
        </p>
      </div>
    </div>
  );
}
