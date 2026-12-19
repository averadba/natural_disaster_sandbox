import { MonitorCog, Settings, Volume2, VolumeX } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Select, Slider, Toggle } from '../common/controls';
import { QUALITY_PRESETS, useSettings, type QualityPreset } from '../../state/settingsStore';
import { useSim } from '../../state/simStore';
import { useConfig } from '../../state/configStore';
import { removeKey, STORAGE_KEYS } from '../../persistence/storage';

export function GraphicsModal({ onClose }: { onClose: () => void }) {
  const g = useSettings((s) => s.graphics);
  const set = useSettings((s) => s.setGraphics);
  const applyPreset = useSettings((s) => s.applyPreset);
  const recommended = useSettings((s) => s.recommended);
  const measured = useSettings((s) => s.measuredFps);
  const diagnostics = useSettings((s) => s.diagnostics);
  const setDiagnostics = useSettings((s) => s.setDiagnostics);
  const status = useSim((s) => s.status);
  const simLocked = status === 'running' || status === 'paused';
  return (
    <Modal title="Graphics & performance" onClose={onClose} icon={<MonitorCog size={16} className="text-accent-400" />}>
      <div className="space-y-4">
        <div className="grid grid-cols-4 gap-1.5">
          {(Object.keys(QUALITY_PRESETS) as QualityPreset[]).map((p) => (
            <button key={p} onClick={() => applyPreset(p)} disabled={simLocked && QUALITY_PRESETS[p].waterGrid !== g.waterGrid} className={`rounded-md border px-2 py-2 text-xs capitalize disabled:opacity-40 ${g.preset === p ? 'border-accent-400/60 bg-accent-400/10 text-accent-200' : 'border-white/10 text-slate-300 hover:bg-white/5'}`}>
              {p}
              {recommended === p && <div className="text-[9px] text-emerald-300">recommended</div>}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">
          {measured ? `Measured ≈ ${measured} FPS during the last run. ` : 'A recommendation appears after a few seconds of simulation. '}
          Preset: <span className="text-slate-300">{g.preset}</span>. Changing water grid or debris limits regenerates the run{simLocked ? ' (pause/reset first)' : ''}.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-3">
            <Slider label="Max pixel ratio" value={g.pixelRatio} min={0.75} max={2} step={0.25} onChange={(v) => set({ pixelRatio: v })} />
            <Slider label="Render resolution" value={g.renderScale} min={0.5} max={1} step={0.05} onChange={(v) => set({ renderScale: v })} format={(v) => `${Math.round(v * 100)}%`} />
            <Select label="Shadow quality" value={g.shadows} options={[{ value: 'off', label: 'Off' }, { value: 'low', label: 'Low' }, { value: 'high', label: 'High' }]} onChange={(v) => set({ shadows: v })} />
            <Select label="Water rendering quality" value={g.waterQuality} options={[{ value: 'basic', label: 'Basic (no detail normals)' }, { value: 'standard', label: 'Standard' }, { value: 'high', label: 'High' }]} onChange={(v) => set({ waterQuality: v })} />
            <Select label="Texture quality" value={String(g.textureSize)} options={[{ value: '1024', label: 'Low (1024²)' }, { value: '2048', label: 'Medium (2048²)' }, { value: '4096', label: 'High (4096²)' }]} onChange={(v) => set({ textureSize: Number(v) })} />
          </div>
          <div className="space-y-3">
            <Slider label="Water simulation grid" value={g.waterGrid} min={96} max={256} step={16} unit="cells" disabled={simLocked} onChange={(v) => set({ waterGrid: v })} help="Cells per side over the 1.6 km domain. Higher = finer flow detail and more CPU." />
            <Slider label="Particle density" value={g.particleDensity} min={0} max={1} step={0.05} onChange={(v) => set({ particleDensity: v })} format={(v) => `${Math.round(v * 100)}%`} />
            <Slider label="Debris limit (physics quality)" value={g.debrisLimit} min={50} max={2000} step={50} disabled={simLocked} onChange={(v) => set({ debrisLimit: v })} />
            <Slider label="Draw distance" value={g.drawDistance} min={2000} max={12000} step={500} unit="m" onChange={(v) => set({ drawDistance: v })} />
            <Toggle label="Anti-aliasing (MSAA)" checked={g.antialias} onChange={(v) => set({ antialias: v })} />
            <Toggle label="Atmospheric fog" checked={g.atmosphere} onChange={(v) => set({ atmosphere: v })} />
            <Toggle label="Diagnostics overlay" checked={diagnostics} onChange={setDiagnostics} />
          </div>
        </div>
        <p className="text-[11px] text-slate-500">Bloom / post-processing is not implemented yet (see ROADMAP.md).</p>
      </div>
    </Modal>
  );
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const audio = useSettings((s) => s.audio);
  const setAudio = useSettings((s) => s.setAudio);
  const atm = useSettings((s) => s.atmosphere);
  const setAtm = useSettings((s) => s.setAtmosphere);
  const resetConfig = useConfig((s) => s.resetDefaults);
  const disaster = useConfig((s) => s.disaster);
  const hour = Math.floor(atm.timeOfDay);
  const minutes = Math.round((atm.timeOfDay - hour) * 60);
  return (
    <Modal title="Settings" onClose={onClose} icon={<Settings size={16} className="text-accent-400" />}>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-3">
          <div className="label">Environment & atmosphere</div>
          <Slider label="Time of day" value={atm.timeOfDay} min={5} max={20} step={0.25} onChange={(v) => setAtm({ timeOfDay: v })} format={() => `${hour.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`} />
          <Select label="Weather" disabled={disaster === 'hurricane'} value={disaster === 'hurricane' ? 'stormy' : atm.weather} options={[{ value: 'clear', label: 'Clear skies' }, { value: 'cloudy', label: 'Cloudy' }, { value: 'stormy', label: 'Stormy (rain)' }]} onChange={(v) => setAtm({ weather: v })} />
          <Slider label="Fog density" value={atm.fogDensity} min={0} max={1} step={0.05} onChange={(v) => setAtm({ fogDensity: v })} format={(v) => `${Math.round(v * 100)}%`} />
          {disaster === 'hurricane' && <p className="text-[11px] text-slate-500">Hurricanes always use stormy skies; rain follows the simulated storm.</p>}
          <p className="text-[11px] text-slate-500">Sun direction follows the time of day.</p>
        </div>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="label">Audio</span>
            <button className="btn" onClick={() => setAudio({ muted: !audio.muted })} aria-label={audio.muted ? 'Unmute' : 'Mute'}>
              {audio.muted ? <VolumeX size={13} /> : <Volume2 size={13} />} {audio.muted ? 'Muted' : 'On'}
            </button>
          </div>
          <Slider label="Master volume" value={audio.master} min={0} max={1} step={0.05} onChange={(v) => setAudio({ master: v })} format={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Ambient ocean" value={audio.ambient} min={0} max={1} step={0.05} onChange={(v) => setAudio({ ambient: v })} format={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Effects (impacts, collapses)" value={audio.effects} min={0} max={1} step={0.05} onChange={(v) => setAudio({ effects: v })} format={(v) => `${Math.round(v * 100)}%`} />
          <p className="text-[11px] text-slate-500">All sounds are synthesised in the browser (no audio files). Audio starts after you press Start.</p>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-4">
        <button className="btn" onClick={resetConfig}>Reset simulation parameters to defaults</button>
        <button
          className="btn hover:text-red-300"
          onClick={() => {
            if (!window.confirm('Delete all saved scenarios, runs, views and settings stored in this browser? This cannot be undone.')) return;
            Object.values(STORAGE_KEYS).forEach(removeKey);
            window.location.reload();
          }}
        >
          Clear all local data
        </button>
      </div>
    </Modal>
  );
}
