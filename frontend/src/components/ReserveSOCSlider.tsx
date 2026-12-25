import React from 'react';

interface Props {
  value: number;
  onChange: (v: number) => void;
}

export const ReserveSOCSlider: React.FC<Props> = ({ value, onChange }) => {
  const getStatus = (soc: number) => {
    if (soc <= 10) {
      return {
        dot: 'bg-red-500',
        badge: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
        label: 'Low buffer',
        msg: 'Minimal margin — higher risk of range anxiety on long legs.',
      };
    }
    if (soc <= 20) {
      return {
        dot: 'bg-emerald-500',
        badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
        label: 'Recommended',
        msg: 'Balanced safety reserve for most highway EV trips.',
      };
    }
    if (soc <= 30) {
      return {
        dot: 'bg-amber-500',
        badge: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
        label: 'Extra safety',
        msg: 'Conservative buffer — may add an extra charging stop.',
      };
    }
    return {
      dot: 'bg-slate-500',
      badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      label: 'Max buffer',
      msg: 'Maximum reserve — fewer kilometers usable per charge.',
    };
  };

  const s = getStatus(value);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${s.dot}`} />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Reserve SOC
          </span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.badge}`}>
            {s.label}
          </span>
        </div>
        <span className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">
          {value}%
        </span>
      </div>

      <input
        type="range"
        min={5}
        max={40}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-emerald-600 dark:bg-slate-700 dark:accent-emerald-500"
      />

      <div className="mt-1.5 flex justify-between text-[10px] font-medium text-slate-400">
        <span>5%</span>
        <span>15%</span>
        <span>25%</span>
        <span>40%</span>
      </div>

      <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
        {s.msg}
      </p>
    </div>
  );
};