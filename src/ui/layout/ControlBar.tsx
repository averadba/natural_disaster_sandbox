import { useEffect, useRef, useState } from 'react';
import { Bookmark, Camera, Circle, Clapperboard, Eye, Footprints, Map, Pause, Play, Plane, RefreshCw, RotateCcw, Rotate3d, Square, Trash2, Waves, LocateFixed, Building } from 'lucide-react';
import { useSim } from '../../state/simStore';
import { useUi, type CameraMode } from '../../state/uiStore';
import { controller } from '../../simulation/controller';
import { cameraBridge } from '../../render/camera/cameraBridge';
import { CanvasRecorder, saveCanvasPNG, timestamp } from '../../persistence/exporters';
import { makeId } from '../../persistence/scenario';
import { fmtTime } from '../common/format';

const SPEEDS = [0.5, 1, 2, 4, 8];
const CAMERAS: { id: CameraMode; label: string; icon: React.ReactNode }[] = [
  { id: 'orbit', label: 'Free orbit', icon: <Rotate3d size={15} /> },
  { id: 'cinematic', label: 'Cinematic', icon: <Clapperboard size={15} /> },
  { id: 'topdown', label: 'Top-down', icon: <Map size={15} /> },
  { id: 'street', label: 'Street level', icon: <Building size={15} /> },
  { id: 'firstperson', label: 'First-person (drag to look, WASD to walk)', icon: <Footprints size={15} /> },
  { id: 'aerial', label: 'Aerial flyover', icon: <Plane size={15} /> },
  { id: 'wave', label: 'Follow wave front', icon: <Waves size={15} /> },
];

const recorder = new CanvasRecorder();

function ViewsMenu() {
  const [open, setOpen] = useState(false);
  const views = useUi((s) => s.savedViews);
  const addView = useUi((s) => s.addView);
  const removeView = useUi((s) => s.removeView);
  const requestView = useUi((s) => s.requestView);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [open]);
  const save = () => {
    const cam = cameraBridge.camera;
    const tgt = cameraBridge.target;
    if (!cam || !tgt) return;
    addView({ id: makeId(), name: `View ${views.length + 1}`, position: cam.position.toArray() as [number, number, number], target: tgt.toArray() as [number, number, number] });
  };
  return (
    <div className="relative" ref={ref}>
      <button className="btn-icon" onClick={() => setOpen((v) => !v)} aria-label="Saved camera views" title="Saved camera views">
        <Bookmark size={15} />
      </button>
      {open && (
        <div className="glass absolute bottom-full right-0 z-40 mb-2 w-56 rounded-lg p-2 text-xs">
          <button className="btn w-full" onClick={save}>
            <Bookmark size={12} /> Save current view
          </button>
          <div className="mt-2 max-h-48 space-y-0.5 overflow-y-auto">
            {views.length === 0 && <p className="px-1 py-2 text-[11px] text-slate-500">No saved views yet.</p>}
            {views.map((v) => (
              <div key={v.id} className="flex items-center justify-between rounded px-1.5 py-1 hover:bg-white/5">
                <button className="flex-1 text-left text-slate-200" onClick={() => { requestView(v); setOpen(false); }}>
                  {v.name}
                </button>
                <button className="text-slate-500 hover:text-red-300" onClick={() => removeView(v.id)} aria-label={`Delete ${v.name}`}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ControlBar() {
  const status = useSim((s) => s.status);
  const time = useSim((s) => s.time);
  const duration = useSim((s) => s.duration);
  const speed = useSim((s) => s.speed);
  const setSpeed = useSim((s) => s.setSpeed);
  const crestTimes = useSim((s) => s.crestTimes);
  const pushToast = useSim((s) => s.pushToast);
  const cameraMode = useUi((s) => s.cameraMode);
  const setCameraMode = useUi((s) => s.setCameraMode);
  const cameraSpeed = useUi((s) => s.cameraSpeed);
  const setCameraSpeed = useUi((s) => s.setCameraSpeed);
  const resetCamera = useUi((s) => s.resetCamera);
  const recording = useUi((s) => s.recording);
  const setRecording = useUi((s) => s.setRecording);
  const busy = status === 'generating';
  const progress = Math.min(1, time / Math.max(1, duration));

  const primary = () => {
    if (status === 'running') controller.pause();
    else if (status === 'paused') controller.resume();
    else void controller.start();
  };
  const primaryLabel = status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : status === 'completed' ? 'Run again' : 'Start';

  const toggleRecord = async () => {
    const canvas = cameraBridge.canvas;
    if (!canvas) return;
    if (!CanvasRecorder.isSupported()) {
      pushToast('Video recording is not supported in this browser.', 'warn');
      return;
    }
    if (recording) {
      await recorder.stop(`terraforce-${timestamp()}.webm`);
      setRecording(false);
    } else {
      recorder.start(canvas, 30);
      setRecording(true);
    }
  };

  return (
    <footer className="panel z-20 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t px-3 py-2">
      <div className="flex items-center gap-1.5">
        <button className="btn-primary min-w-[96px]" onClick={primary} disabled={busy || status === 'error'} data-testid="btn-primary" aria-label={primaryLabel}>
          {status === 'running' ? <Pause size={14} /> : <Play size={14} />} {primaryLabel}
        </button>
        <button className="btn" onClick={() => void controller.restart()} disabled={busy} data-testid="btn-restart" title="Restart the run from t = 0">
          <RotateCcw size={13} /> <span className="hidden sm:inline">Restart</span>
        </button>
        <button className="btn" onClick={() => void controller.resetEnvironment()} disabled={busy} data-testid="btn-reset" title="Regenerate the environment and reset">
          <RefreshCw size={13} /> <span className="hidden sm:inline">Reset</span>
        </button>
      </div>

      <div className="flex items-center gap-1" role="group" aria-label="Playback speed">
        {SPEEDS.map((s) => (
          <button key={s} onClick={() => setSpeed(s)} className={`rounded px-1.5 py-1 font-mono text-[11px] ${speed === s ? 'bg-accent-400/20 text-accent-300' : 'text-slate-400 hover:text-white'}`} aria-pressed={speed === s}>
            {s}×
          </button>
        ))}
      </div>

      <div className="flex min-w-[200px] flex-1 items-center gap-2">
        <span className="font-mono text-[11px] tabular-nums text-slate-300" data-testid="sim-time">{fmtTime(time)}</span>
        <div className="relative h-2 flex-1 rounded-full bg-navy-700" role="progressbar" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Math.round(time)} aria-label="Simulation timeline">
          <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-ocean-500 to-accent-400" style={{ width: `${progress * 100}%` }} />
          {crestTimes.map((t, i) => (
            <div key={i} className="absolute top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded bg-amber-300/80" style={{ left: `${Math.min(100, (t / duration) * 100)}%` }} title={`Wave ${i + 1} enters the domain at ${Math.round(t)} s`} />
          ))}
        </div>
        <span className="font-mono text-[11px] tabular-nums text-slate-500">{fmtTime(duration)}</span>
      </div>

      <div className="flex items-center gap-0.5" role="group" aria-label="Camera modes">
        {CAMERAS.map((c) => (
          <button key={c.id} className={`btn-icon ${cameraMode === c.id ? 'btn-icon-active' : ''}`} onClick={() => setCameraMode(c.id)} title={c.label} aria-label={c.label} aria-pressed={cameraMode === c.id}>
            {c.icon}
          </button>
        ))}
        <button className="btn-icon" onClick={resetCamera} title="Reset camera" aria-label="Reset camera">
          <LocateFixed size={15} />
        </button>
        <ViewsMenu />
        <label className="ml-1 hidden items-center gap-1 text-[10px] text-slate-500 xl:flex" title="Camera movement speed">
          <Eye size={12} />
          <input type="range" min={0.25} max={3} step={0.25} value={cameraSpeed} onChange={(e) => setCameraSpeed(Number(e.target.value))} className="w-16" style={{ ['--fill' as string]: `${((cameraSpeed - 0.25) / 2.75) * 100}%` }} aria-label="Camera speed" />
        </label>
      </div>

      <div className="flex items-center gap-0.5">
        <button className="btn-icon" onClick={() => cameraBridge.canvas && saveCanvasPNG(cameraBridge.canvas, `terraforce-${timestamp()}.png`)} title="Save screenshot (PNG)" aria-label="Save screenshot">
          <Camera size={15} />
        </button>
        <button className={`btn-icon ${recording ? 'text-red-400' : ''}`} onClick={() => void toggleRecord()} title={recording ? 'Stop recording' : 'Record video clip'} aria-label={recording ? 'Stop recording' : 'Record video clip'}>
          {recording ? <Square size={14} fill="currentColor" /> : <Circle size={15} />}
        </button>
      </div>
    </footer>
  );
}
