import { Building2, Dices, Lock, Mountain, RefreshCw, SlidersHorizontal, Sparkles, Waves } from 'lucide-react';
import { TSUNAMI_PARAM_DEFS, TSUNAMI_PRESETS } from '../../disasters/tsunami/params';
import type { ParamDef } from '../../disasters/types';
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
  const src = (def.target === 'params' ? params : env) as unknown as Record<string, unknown>;
  const value = src[def.key];
  const set = (v: unknown) => {
    if (def.target === 'params') setParam(def.key as never, v as never);
    else setEnvironment({ [def.key]: v });
  };
  if (def.kind === 'number') {
    let max = def.max ?? 1;
    if (def.key === 'waveHeight') max = Math.min(max, Math.floor(0.6 * env.waterDepth * 2) / 2);
    if (def.key === 'barrierHeight' && !env.barriers) return null;
    return <Slider label={def.label} value={Number(value)} min={def.min ?? 0} max={max} step={def.step ?? 1} unit={def.unit} help={def.help} disabled={disabled} badge={def.illustrative ? <IllustrativeBadge /> : undefined} onChange={set} />;
  }
  if (def.kind === 'boolean') return <Toggle label={def.label} checked={Boolean(value)} onChange={set} disabled={disabled} help={def.help} />;
  if (def.kind === 'select' && def.options) return <Select label={def.label} value={String(value)} options={def.options} onChange={set} disabled={disabled} />;
  return null;
}

export function ConfigPanel() {
  const advanced = useConfig((s) => s.advanced);
  const setAdvanced = useConfig((s) => s.setAdvanced);
  const presetId = useConfig((s) => s.presetId);
  const applyPreset = useConfig((s) => s.applyPreset);
  const env = useConfig((s) => s.environment);
  const params = useConfig((s) => s.params);
  const setEnvironment = useConfig((s) => s.setEnvironment);
  const randomizeSeed = useConfig((s) => s.randomizeSeed);
  const status = useSim((s) => s.status);
  const crestTimes = useSim((s) => s.crestTimes);
  const locked = status === 'running' || status === 'paused';
  const defs = TSUNAMI_PARAM_DEFS.filter((d) => d.key !== 'seed' && (advanced || !d.advanced));
  const group = (g: ParamDef['group']) => defs.filter((d) => d.group === g);
  const celerity = Math.sqrt(GRAVITY * params.speedFactor ** 2 * env.waterDepth);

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
        <Section title="Presets" icon={<Sparkles size={12} />}>
          <div className="grid grid-cols-2 gap-1.5">
            {TSUNAMI_PRESETS.map((p) => (
              <button key={p.id} disabled={locked} onClick={() => applyPreset(p.id)} title={p.description} className={`rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors disabled:opacity-40 ${presetId === p.id ? 'border-accent-400/60 bg-accent-400/10 text-accent-200' : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'}`}>
                <div className="font-semibold">{p.name}</div>
                <div className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-slate-500">{p.description}</div>
              </button>
            ))}
          </div>
        </Section>
        <Section title="Wave characteristics" icon={<Waves size={12} />}>
          {group('wave').map((d) => <ParamControl key={d.key} def={d} disabled={locked} />)}
          <div className="rounded-md bg-navy-950/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
            Offshore wave speed √(g·h) ≈ <span className="text-accent-300">{celerity.toFixed(1)} m/s</span>
            {crestTimes.length > 0 && (
              <>
                {' '}· crests enter at <span className="text-accent-300">{crestTimes.map((t) => `${Math.round(t)}s`).join(', ')}</span>
              </>
            )}
          </div>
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
          Values marked <IllustrativeBadge /> are illustrative rather than scientifically calibrated. Wave height is capped at 60% of offshore depth to keep the solver stable. See Help → Simulation model.
        </p>
      </div>
    </div>
  );
}
