import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowUp, Layers, Loader2, X } from 'lucide-react';
import { useUi, type OverlayMode } from '../../state/uiStore';
import { useSim } from '../../state/simStore';
import { useConfig } from '../../state/configStore';
import { stormCategory } from '../../disasters/hurricane/storm';
import { useSettings } from '../../state/settingsStore';
import { renderStats } from '../../render/camera/cameraBridge';
import { ASH_OVERLAY_MAX, turboCss } from '../../render/overlays/colormaps';
import { Slider, Toggle } from '../common/controls';
import { DAMAGE_STATE_LABELS } from '../../engine/damage/damageModel';
import { DAMAGE_COLORS } from '../panels/chartTheme';
import { ZONES } from '../../engine/environment/rasterize';

const OVERLAYS: { id: OverlayMode; label: string }[] = [
  { id: 'none', label: 'Realistic (no overlay)' },
  { id: 'depth', label: 'Flood depth heat map' },
  { id: 'velocity', label: 'Water velocity heat map' },
  { id: 'maxDepth', label: 'Peak inundation depth' },
  { id: 'elevation', label: 'Terrain elevation' },
  { id: 'damage', label: 'Structural damage heat map' },
  { id: 'zones', label: 'Impact zones' },
];
const VOLCANO_OVERLAYS: typeof OVERLAYS = [
  { id: 'lava', label: 'Lava thickness' },
  { id: 'ash', label: 'Ash thickness' },
];

function Gradient({ min, max, unit }: { min: string; max: string; unit: string }) {
  const stops = Array.from({ length: 9 }, (_, i) => turboCss(i / 8)).join(',');
  return (
    <div>
      <div className="h-2 w-44 rounded" style={{ background: `linear-gradient(90deg, ${stops})` }} />
      <div className="mt-0.5 flex justify-between font-mono text-[10px] text-slate-400">
        <span>{min}</span>
        <span>{unit}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

function Legend() {
  const overlay = useUi((s) => s.overlay);
  const status = useUi((s) => s.showBuildingStatus);
  const line = useUi((s) => s.showInundationLine);
  if (overlay === 'none' && !status && !line) return null;
  return (
    <div className="glass pointer-events-auto absolute bottom-3 left-3 rounded-lg px-3 py-2 text-[11px]" data-testid="overlay-legend">
      {overlay === 'depth' && (<><div className="mb-1 text-slate-300">Water depth</div><Gradient min="0" max="8+" unit="m" /></>)}
      {overlay === 'maxDepth' && (<><div className="mb-1 text-slate-300">Peak depth reached (land)</div><Gradient min="0" max="8+" unit="m" /></>)}
      {overlay === 'velocity' && (<><div className="mb-1 text-slate-300">Flow speed</div><Gradient min="0" max="12+" unit="m/s" /></>)}
      {overlay === 'lava' && (<><div className="mb-1 text-slate-300">Lava thickness</div><Gradient min="0" max="10+" unit="m" /></>)}
      {overlay === 'ash' && (<><div className="mb-1 text-slate-300">Ash thickness</div><Gradient min="0" max={`${ASH_OVERLAY_MAX * 100}+`} unit="cm" /></>)}
      {overlay === 'elevation' && (
        <>
          <div className="mb-1 text-slate-300">Terrain elevation</div>
          <div className="h-2 w-44 rounded" style={{ background: 'linear-gradient(90deg,#081a4d,#1a738f,#d9d199,#4d9940,#8c804d,#f2f2f2)' }} />
          <div className="mt-0.5 flex justify-between font-mono text-[10px] text-slate-400"><span>−40</span><span>0 m</span><span>45+</span></div>
        </>
      )}
      {overlay === 'zones' && (
        <div className="space-y-0.5">
          {ZONES.map((z, i) => (
            <div key={z.name} className="flex items-center gap-1.5 text-slate-300">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: ['#1a4d99', '#f04545', '#fa923d', '#facc33', '#66bf66'][i] }} />
              {z.name}
            </div>
          ))}
        </div>
      )}
      {(overlay === 'damage' || status) && (
        <div className="mt-1 space-y-0.5">
          <div className="text-slate-300">Building damage state</div>
          {DAMAGE_STATE_LABELS.map((l, i) => (
            <div key={l} className="flex items-center gap-1.5 text-slate-300">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: DAMAGE_COLORS[i] }} />
              {l}
            </div>
          ))}
        </div>
      )}
      {line && <div className="mt-1 flex items-center gap-1.5 text-slate-300"><span className="h-0.5 w-4 bg-[#ff2e40]" /> Inundation boundary</div>}
    </div>
  );
}

function OverlayMenu() {
  const [open, setOpen] = useState(false);
  const ui = useUi();
  const ref = useRef<HTMLDivElement>(null);
  const volcano = useConfig((s) => s.disaster === 'volcano');
  const { overlay, setOverlay } = ui;
  useEffect(() => {
    if (!volcano && (overlay === 'lava' || overlay === 'ash')) setOverlay('none');
  }, [volcano, overlay, setOverlay]);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [open]);
  const analytical = ui.overlay !== 'none' || ui.showBuildingStatus || ui.showFlowVectors;
  return (
    <div className="pointer-events-auto absolute left-3 top-3 flex items-start gap-2" ref={ref}>
      <div className="glass flex rounded-lg p-0.5 text-[11px]" role="tablist" aria-label="Rendering mode">
        <button role="tab" aria-selected={!analytical} className={`rounded-md px-2.5 py-1 ${!analytical ? 'bg-accent-400/20 text-accent-300' : 'text-slate-400'}`} onClick={() => { ui.setOverlay('none'); if (ui.showBuildingStatus) ui.toggle('showBuildingStatus'); if (ui.showFlowVectors) ui.toggle('showFlowVectors'); }}>
          Realistic
        </button>
        <button role="tab" aria-selected={analytical} className={`rounded-md px-2.5 py-1 ${analytical ? 'bg-accent-400/20 text-accent-300' : 'text-slate-400'}`} onClick={() => { if (ui.overlay === 'none') ui.setOverlay(volcano ? 'ash' : 'depth'); if (!ui.showBuildingStatus) ui.toggle('showBuildingStatus'); }}>
          Analytical
        </button>
      </div>
      <div className="relative">
        <button className="glass btn-icon" onClick={() => setOpen((v) => !v)} aria-label="Visualization overlays" title="Visualization overlays" data-testid="overlay-menu">
          <Layers size={15} />
        </button>
        {open && (
          <div className="glass absolute left-0 top-full z-30 mt-2 w-64 space-y-3 rounded-lg p-3">
            <div className="label">Overlay</div>
            <div className="space-y-0.5">
              {[...OVERLAYS, ...(volcano ? VOLCANO_OVERLAYS : [])].map((o) => (
                <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-slate-200 hover:bg-white/5">
                  <input type="radio" name="overlay" checked={ui.overlay === o.id} onChange={() => ui.setOverlay(o.id)} className="accent-cyan-400" />
                  {o.label}
                </label>
              ))}
            </div>
            <Slider label="Overlay opacity" value={ui.overlayOpacity} min={0.1} max={1} step={0.05} onChange={ui.setOverlayOpacity} format={(v) => `${Math.round(v * 100)}%`} />
            <div className="space-y-2 border-t border-white/10 pt-2">
              <Toggle label="Flow direction vectors" checked={ui.showFlowVectors} onChange={() => ui.toggle('showFlowVectors')} />
              <Toggle label="Inundation boundary" checked={ui.showInundationLine} onChange={() => ui.toggle('showInundationLine')} />
              <Toggle label="Building damage status" checked={ui.showBuildingStatus} onChange={() => ui.toggle('showBuildingStatus')} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Diagnostics() {
  const enabled = useSettings((s) => s.diagnostics);
  const computeMs = useSim((s) => s.computeMs);
  const metrics = useSim((s) => s.metrics);
  const usingWorker = useSim((s) => s.usingWorker);
  const dt = useSim((s) => s.dt);
  const [, force] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => force((v) => v + 1), 500);
    return () => clearInterval(id);
  }, [enabled]);
  if (!enabled) return null;
  const rows: [string, string][] = [
    ['FPS', renderStats.fps.toFixed(0)],
    ['Frame time', `${renderStats.frameMs.toFixed(1)} ms`],
    ['Draw calls', String(renderStats.calls)],
    ['Triangles', renderStats.triangles.toLocaleString()],
    ['Rendered objects', renderStats.objects.toLocaleString()],
    ['Floating bodies', String(metrics?.debrisActive ?? 0)],
    ['Sim compute', `${computeMs.toFixed(1)} ms/frame`],
    ['Sim step Δt', `${dt.toFixed(3)} s`],
    ['Sim thread', usingWorker ? 'Web Worker' : 'main thread'],
  ];
  return (
    <div className="glass pointer-events-none absolute right-3 top-3 rounded-lg px-3 py-2 font-mono text-[10px]" data-testid="diagnostics">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4">
          <span className="text-slate-500">{k}</span>
          <span className="text-accent-300">{v}</span>
        </div>
      ))}
    </div>
  );
}

function Toasts() {
  const toasts = useSim((s) => s.toasts);
  const dismiss = useSim((s) => s.dismissToast);
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 z-20 flex w-[min(92%,420px)] -translate-x-1/2 flex-col gap-1.5" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`glass pointer-events-auto flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${t.tone === 'danger' ? 'text-red-200' : t.tone === 'warn' ? 'text-amber-200' : t.tone === 'success' ? 'text-emerald-200' : 'text-slate-200'}`}>
          <span>{t.text}</span>
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="text-slate-500 hover:text-white">
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Live storm conditions; the arrow points inland for onshore wind. */
function StormReadout() {
  const storm = useSim((s) => s.metrics?.storm);
  const maxWind = useConfig((s) => s.params.maxWind);
  if (!storm) return null;
  const share = storm.windSpeed > 1 ? storm.onshoreWind / storm.windSpeed : 0;
  const direction = storm.windSpeed < 8 ? 'calm' : share > 0.4 ? 'onshore' : share < -0.4 ? 'offshore' : 'along the coast';
  return (
    <div className="glass absolute left-3 top-14 rounded-lg px-3 py-2 text-[11px] text-slate-300" data-testid="storm-readout">
      <div className="font-semibold text-white">{stormCategory(maxWind)}</div>
      <div className="flex items-center gap-1">
        {direction === 'onshore' && <ArrowUp size={11} className="text-amber-300" />}
        {direction === 'offshore' && <ArrowUp size={11} className="rotate-180 text-accent-300" />}
        Wind {storm.windSpeed.toFixed(0)} m/s, {direction}
      </div>
      <div>Eye {storm.eyeDistance.toFixed(0)} km away</div>
    </div>
  );
}

/** Live eruption state. */
function EruptionReadout() {
  const v = useSim((s) => s.metrics?.volcano);
  if (!v) return null;
  const erupting = v.columnHeight > 0.5;
  return (
    <div className="glass absolute left-3 top-14 rounded-lg px-3 py-2 text-[11px] text-slate-300" data-testid="eruption-readout">
      <div className="font-semibold text-white">{v.pdcActive ? 'Pyroclastic flow moving' : erupting ? 'Erupting' : 'Volcano quiet'}</div>
      <div>Ash column {v.columnHeight.toFixed(1)} km</div>
      {v.lavaVolume > 0 && <div>Lava {(v.lavaReach / 1000).toFixed(2)} km from summit</div>}
    </div>
  );
}

export function ViewportOverlays() {
  const status = useSim((s) => s.status);
  const error = useSim((s) => s.error);
  return (
    <div className="pointer-events-none absolute inset-0">
      <OverlayMenu />
      <StormReadout />
      <EruptionReadout />
      <Diagnostics />
      <Toasts />
      <Legend />
      {status === 'generating' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="glass flex items-center gap-2 rounded-lg px-4 py-2 text-xs text-slate-200" data-testid="generating">
            <Loader2 size={14} className="animate-spin text-accent-400" /> Generating environment…
          </div>
        </div>
      )}
      {status === 'error' && (
        <div className="absolute inset-0 flex items-center justify-center p-4">
          <div className="glass pointer-events-auto max-w-md rounded-lg px-4 py-3 text-xs text-red-200">
            <div className="flex items-center gap-2 font-semibold"><AlertTriangle size={14} /> Simulation error</div>
            <p className="mt-1 text-slate-300">{error}</p>
          </div>
        </div>
      )}
      <div className="absolute bottom-2 right-3 max-w-[60%] text-right text-[10px] leading-tight text-slate-400/80 [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]">
        Educational &amp; entertainment simulator — not a validated disaster prediction, evacuation-planning or emergency-management tool.
      </div>
    </div>
  );
}
