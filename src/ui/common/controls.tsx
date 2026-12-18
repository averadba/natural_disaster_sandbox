import { useId, type ReactNode } from 'react';
import { Info } from 'lucide-react';

export function Slider({ label, value, min, max, step, unit, onChange, disabled, badge, help, format }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
  disabled?: boolean;
  badge?: ReactNode;
  help?: string;
  format?: (v: number) => string;
}) {
  const id = useId();
  const fill = `${((value - min) / (max - min)) * 100}%`;
  const decimals = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-1.5 text-xs text-slate-300">
          {label}
          {help && (
            <span title={help} className="text-slate-500 hover:text-slate-300">
              <Info size={11} />
            </span>
          )}
          {badge}
        </label>
        <span className="font-mono text-[11px] text-accent-300 tabular-nums">
          {format ? format(value) : value.toFixed(decimals)}
          {unit ? <span className="ml-0.5 text-slate-500">{unit}</span> : null}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        style={{ ['--fill' as string]: fill }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Toggle({ label, checked, onChange, disabled, help }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; help?: string }) {
  return (
    <label className={`flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-300 ${disabled ? 'opacity-40' : ''}`} title={help}>
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-4.5 w-8 rounded-full transition-colors ${checked ? 'bg-accent-400' : 'bg-navy-600'}`}
      >
        <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-all ${checked ? 'left-4' : 'left-0.5'}`} />
      </button>
    </label>
  );
}

export function Select<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-slate-300">
        {label}
      </label>
      <select id={id} className="input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Section({ title, icon, children, right }: { title: string; icon?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-white/5 px-4 py-4">
      <div className="flex items-center justify-between">
        <h3 className="label flex items-center gap-1.5">
          {icon}
          {title}
        </h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export function IllustrativeBadge() {
  return (
    <span className="chip bg-amber-400/10 text-amber-300" title="Illustrative value — not scientifically calibrated">
      illus.
    </span>
  );
}
