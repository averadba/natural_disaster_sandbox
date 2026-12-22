import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Expand, FolderOpen, GitCompare, HelpCircle, MonitorCog, Mountain, Settings, Shrink, Waves, Wind } from 'lucide-react';
import { DISASTERS } from '../../disasters/registry';
import { getDisasterModule, isActiveDisaster } from '../../disasters/modules';
import { ENVIRONMENTS } from '../../engine/environment/generate';
import { useConfig } from '../../state/configStore';
import { useSim } from '../../state/simStore';
import { useUi } from '../../state/uiStore';

export function Logo() {
  return (
    <div className="flex items-center gap-2 select-none">
      <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden>
        <defs>
          <linearGradient id="tfg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#1e40af" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="14" fill="#0d172b" />
        <path d="M8 42c8-14 16-22 26-22 7 0 11 5 11 10-4-3-9-3-12 1 6 0 11 4 14 12H8z" fill="url(#tfg)" />
        <circle cx="46" cy="18" r="5" fill="#67e8f9" />
      </svg>
      <div className="leading-none">
        <div className="text-sm font-bold tracking-wide text-white">
          Terra<span className="text-accent-400">Force</span>
        </div>
        <div className="hidden text-[9px] uppercase tracking-[0.2em] text-slate-500 sm:block">Disaster Simulator</div>
      </div>
    </div>
  );
}

function Menu({ label, icon, children }: { label: string; icon: React.ReactNode; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button className="btn" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        {icon}
        <span className="max-w-[140px] truncate">{label}</span>
        <ChevronDown size={12} />
      </button>
      {open && (
        <div role="menu" className="glass absolute left-0 top-full z-40 mt-1 w-72 rounded-lg p-1">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function TopBar() {
  const disaster = useConfig((s) => s.disaster);
  const setDisaster = useConfig((s) => s.setDisaster);
  const env = useConfig((s) => s.environment);
  const setEnvironment = useConfig((s) => s.setEnvironment);
  const status = useSim((s) => s.status);
  const setModal = useUi((s) => s.setModal);
  const [fs, setFs] = useState(false);
  const locked = status === 'running' || status === 'paused';
  const current = ENVIRONMENTS.find((e) => e.type === env.type);

  useEffect(() => {
    const h = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);

  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };

  return (
    <header className="panel z-30 flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <Logo />
      <div className="mx-2 hidden h-6 w-px bg-white/10 md:block" />
      <Menu label={getDisasterModule(disaster).name} icon={disaster === 'hurricane' ? <Wind size={14} className="text-accent-400" /> : disaster === 'volcano' ? <Mountain size={14} className="text-accent-400" /> : <Waves size={14} className="text-accent-400" />}>
        {(close) => (
          <>
            {locked && <p className="px-3 py-2 text-[11px] text-amber-300">Reset the simulation to change disasters.</p>}
            {DISASTERS.map((d) => (
            <button key={d.id} role="menuitem" disabled={!d.available || locked} onClick={() => { if (isActiveDisaster(d.id)) setDisaster(d.id); close(); }} className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/5 disabled:cursor-not-allowed disabled:text-slate-500 ${d.id === disaster ? 'bg-accent-400/10' : ''}`}>
              {d.name}
              <span className={`chip ${d.available ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/5 text-slate-500'}`}>{d.phase}</span>
            </button>
            ))}
          </>
        )}
      </Menu>
      <Menu label={current?.name ?? 'Environment'} icon={<MonitorCog size={14} className="hidden text-accent-400 sm:block" />}>
        {(close) => (
          <>
            {locked && <p className="px-3 py-2 text-[11px] text-amber-300">Reset the simulation to change environments.</p>}
            {ENVIRONMENTS.map((e) => (
              <button
                key={e.type}
                role="menuitem"
                disabled={!e.available || locked}
                onClick={() => {
                  setEnvironment({ type: e.type });
                  close();
                }}
                className={`w-full rounded-md px-3 py-2 text-left hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50 ${e.type === env.type ? 'bg-accent-400/10' : ''}`}
              >
                <div className="flex items-center justify-between text-xs text-slate-100">
                  {e.name}
                  {!e.available && <span className="chip bg-white/5 text-slate-500">Planned</span>}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{e.description}</div>
              </button>
            ))}
          </>
        )}
      </Menu>
      <div className="flex-1" />
      <button className="btn hidden lg:inline-flex" onClick={() => setModal('scenarios')}>
        <FolderOpen size={14} /> Scenarios
      </button>
      <button className="btn hidden lg:inline-flex" onClick={() => setModal('compare')}>
        <GitCompare size={14} /> Compare
      </button>
      <button className="btn-icon lg:hidden" onClick={() => setModal('scenarios')} aria-label="Scenarios">
        <FolderOpen size={16} />
      </button>
      <button className="btn-icon" onClick={() => setModal('graphics')} aria-label="Graphics settings" title="Graphics settings">
        <MonitorCog size={16} />
      </button>
      <button className="btn-icon" onClick={toggleFs} aria-label="Toggle fullscreen" title="Fullscreen">
        {fs ? <Shrink size={16} /> : <Expand size={16} />}
      </button>
      <button className="btn-icon" onClick={() => setModal('help')} aria-label="Help and documentation" title="Help & documentation">
        <HelpCircle size={16} />
      </button>
      <button className="btn-icon" onClick={() => setModal('settings')} aria-label="Application settings" title="Settings">
        <Settings size={16} />
      </button>
    </header>
  );
}
