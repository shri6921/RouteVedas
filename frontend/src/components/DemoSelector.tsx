import { AlertTriangle, BatteryLow, CheckCircle2, Flame, PlayCircle, Route } from 'lucide-react';

export interface DemoScenarioConfig {
  id: string;
  code: string;
  label: string;
  subtitle: string;
  battery: number;
  origin: string;
  destination: string;
  acOn: boolean;
  trafficMode: 'live' | 'simulated';
  trafficLevel: 'low' | 'medium' | 'high';
  backendScenario: 'normal' | 'low_battery' | 'heavy_traffic' | 'busy_station';
  tone: 'emerald' | 'amber' | 'sky' | 'rose';
}

interface DemoSelectorProps {
  activeScenario: string;
  onSelect: (scenario: string, batteryPct: number, config?: DemoScenarioConfig) => void;
}

export const JUDGE_DEMO_SCENARIOS: DemoScenarioConfig[] = [
  {
    id: 'normal',
    code: 'A',
    label: 'Normal 80%',
    subtitle: 'Direct feasible · 0 stops',
    battery: 80,
    origin: 'Pune',
    destination: 'Mumbai',
    acOn: false,
    trafficMode: 'simulated',
    trafficLevel: 'medium',
    backendScenario: 'normal',
    tone: 'emerald',
  },
  {
    id: 'busy_station',
    code: 'B',
    label: 'Low 20% + Busy',
    subtitle: 'Avoids busy · optimal stop',
    battery: 20,
    origin: 'Pune',
    destination: 'Mumbai',
    acOn: false,
    trafficMode: 'simulated',
    trafficLevel: 'medium',
    backendScenario: 'busy_station',
    tone: 'amber',
  },
  {
    id: 'heavy_traffic',
    code: 'C',
    label: 'Traffic + AC (+8%)',
    subtitle: 'Shows ML energy & ETA shift',
    battery: 65,
    origin: 'Pune',
    destination: 'Mumbai',
    acOn: true,
    trafficMode: 'simulated',
    trafficLevel: 'high',
    backendScenario: 'heavy_traffic',
    tone: 'sky',
  },
  {
    id: 'no_feasible',
    code: 'D',
    label: 'No Feasible 10%',
    subtitle: 'Graceful alert + recovery',
    battery: 10,
    origin: 'Pune',
    destination: 'Mumbai',
    acOn: true,
    trafficMode: 'simulated',
    trafficLevel: 'medium',
    backendScenario: 'low_battery',
    tone: 'rose',
  },
  {
    id: 'long_highway',
    code: 'E',
    label: 'Pune → Surat (25%)',
    subtitle: 'Multi-stop GJ corridor',
    battery: 25,
    origin: 'Pune',
    destination: 'Surat',
    acOn: false,
    trafficMode: 'simulated',
    trafficLevel: 'medium',
    backendScenario: 'normal',
    tone: 'sky',
  },
];

const ACTIVE_STYLES: Record<DemoScenarioConfig['tone'], string> = {
  emerald: 'bg-emerald-500/20 text-emerald-200 border-emerald-400 ring-1 ring-emerald-400/50',
  amber: 'bg-amber-500/20 text-amber-200 border-amber-400 ring-1 ring-amber-400/50',
  sky: 'bg-sky-500/20 text-sky-200 border-sky-400 ring-1 ring-sky-400/50',
  rose: 'bg-rose-500/20 text-rose-200 border-rose-400 ring-1 ring-rose-400/50',
};

export default function DemoSelector({ activeScenario, onSelect }: DemoSelectorProps) {
  return (
    <div className="p-3 rounded-xl bg-slate-900/95 border border-slate-800 space-y-2.5 w-full">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-400">
        <PlayCircle className="w-3.5 h-3.5" />
        <span>Judge Demo Mode — One-Click Scenarios</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        {JUDGE_DEMO_SCENARIOS.map((s) => {
          const isActive = activeScenario === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelect(s.id, s.battery, s)}
              className={`text-left px-3 py-2.5 rounded-lg border text-xs transition ${
                isActive
                  ? ACTIVE_STYLES[s.tone]
                  : 'bg-slate-950 text-slate-200 border-slate-800 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-1 font-bold">
                <span className="truncate">
                  {s.code}: {s.label}
                </span>
                {isActive ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : s.tone === 'emerald' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                ) : s.tone === 'amber' ? (
                  <BatteryLow className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                ) : s.id === 'long_highway' ? (
                  <Route className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                ) : s.tone === 'sky' ? (
                  <Flame className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                )}
              </div>
              <div className={`text-[11px] mt-0.5 truncate ${isActive ? 'opacity-95' : 'text-slate-400'}`}>
                {s.subtitle}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
