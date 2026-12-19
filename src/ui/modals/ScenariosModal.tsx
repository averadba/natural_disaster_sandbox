import { useRef, useState } from 'react';
import { Copy, Download, FolderOpen, Play, Save, Trash2, Upload } from 'lucide-react';
import { Modal } from '../common/Modal';
import { createScenario, deleteScenario, duplicateScenario, listScenarios, parseScenarioJSON, saveScenario, type Scenario } from '../../persistence/scenario';
import { downloadText, timestamp } from '../../persistence/exporters';
import { getDisasterModule } from '../../disasters/modules';
import { useConfig } from '../../state/configStore';
import { useSettings } from '../../state/settingsStore';
import { useSim } from '../../state/simStore';

export function ScenariosModal({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Scenario[]>(() => listScenarios());
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const status = useSim((s) => s.status);
  const locked = status === 'running' || status === 'paused';
  const pushToast = useSim((s) => s.pushToast);

  const current = () => {
    const { disaster, environment, params } = useConfig.getState();
    return createScenario(name || `Scenario ${list.length + 1}`, disaster, environment, params, useSettings.getState().graphics.waterGrid);
  };
  const load = (s: Scenario) => {
    useConfig.getState().load(s.disaster, s.environment, s.params);
    if (s.waterGrid !== useSettings.getState().graphics.waterGrid) useSettings.getState().setGraphics({ waterGrid: s.waterGrid });
    pushToast(`Loaded "${s.name}"`, 'success');
    onClose();
  };
  const onImport = async (file: File) => {
    if (file.size > 200_000) return setErrors(['File is too large to be a TerraForce scenario.']);
    const res = parseScenarioJSON(await file.text());
    if (!res.ok || !res.value) return setErrors(res.errors);
    setErrors([]);
    setList(saveScenario(res.value));
    pushToast(`Imported "${res.value.name}"`, 'success');
  };

  return (
    <Modal title="Scenarios" onClose={onClose} icon={<FolderOpen size={16} className="text-accent-400" />}>
      <div className="space-y-4">
        <div className="flex gap-2">
          <input className="input" placeholder="Scenario name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Scenario name" />
          <button className="btn-primary shrink-0" onClick={() => { setList(saveScenario(current())); setName(''); }}>
            <Save size={13} /> Save current
          </button>
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={() => downloadText(JSON.stringify(current(), null, 2), `terraforce-scenario-${timestamp()}.json`)}>
            <Download size={13} /> Export current as JSON
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            <Upload size={13} /> Import JSON
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" data-testid="import-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); e.target.value = ''; }} />
        </div>
        {errors.length > 0 && (
          <div className="rounded-md border border-red-400/30 bg-red-400/5 p-2 text-xs text-red-200" role="alert">
            <strong>Import failed:</strong>
            <ul className="list-disc pl-4">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}
        {locked && <p className="text-xs text-amber-300">Pause/restart is required before loading a scenario; loading applies on the next run.</p>}
        <div className="divide-y divide-white/5 rounded-lg border border-white/10">
          {list.length === 0 && <p className="p-4 text-center text-xs text-slate-500">No saved scenarios yet.</p>}
          {list.map((s) => (
            <div key={s.id} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-slate-100">{s.name}</div>
                <div className="truncate text-[11px] text-slate-500">
                  {getDisasterModule(s.disaster).name} · {s.environment.type} · seed {s.environment.seed} · {getDisasterModule(s.disaster).summarize(s.params)}
                  {s.environment.barriers ? ` · seawall ${s.environment.barrierHeight} m` : ''} · v{s.simulationVersion}
                </div>
              </div>
              <button className="btn-icon" disabled={locked} onClick={() => load(s)} title="Load" aria-label={`Load ${s.name}`}><Play size={14} /></button>
              <button className="btn-icon" onClick={() => setList(duplicateScenario(s.id))} title="Duplicate" aria-label={`Duplicate ${s.name}`}><Copy size={14} /></button>
              <button className="btn-icon" onClick={() => downloadText(JSON.stringify(s, null, 2), `${s.name.replace(/\W+/g, '-')}.json`)} title="Export JSON" aria-label={`Export ${s.name}`}><Download size={14} /></button>
              <button className="btn-icon hover:text-red-300" onClick={() => setList(deleteScenario(s.id))} title="Delete" aria-label={`Delete ${s.name}`}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
