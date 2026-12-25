import { BatteryCharging, Moon, Route, Sun, Zap } from 'lucide-react';

interface HeaderProps {
  title: string;
  description: string;
  apiOnline: boolean;
  apiLatencyMs?: number | null;
  liveTrafficEnabled?: boolean;
  demoScenario: string;
  theme: 'dark' | 'light';
  onToggleTheme: (originX: number, originY: number) => void;
  onRetryApi?: () => void;
}

export default function Header({
  title,
  description,
  demoScenario,
  theme,
  onToggleTheme,
}: HeaderProps) {
  return (
    <header className="journey-header relative z-30 overflow-hidden border-b border-slate-800 bg-slate-950">
      <div className="journey-header-grid absolute inset-0 opacity-25" />
      <div className="journey-header-glow absolute right-[12%] top-[-90px] h-52 w-52 rounded-full bg-emerald-400/20 blur-[70px]" />
      <div className="relative px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="journey-mark relative h-12 w-12 shrink-0 rounded-2xl border border-emerald-300/30 bg-emerald-400 text-slate-950 flex items-center justify-center shadow-[0_10px_35px_rgba(52,211,153,.25)]">
            <Route className="w-6 h-6" strokeWidth={2.3} />
            <Zap className="absolute -right-1 -top-1 w-4 h-4 fill-amber-300 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-white">{title}</h1>
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-emerald-300">
                <BatteryCharging className="w-3 h-3" />
                EV intelligence
              </span>
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-300">{description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 text-xs relative">
        {demoScenario !== 'normal' && (
          <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 font-medium">
            SIMULATED: {demoScenario.replace('_', ' ').toUpperCase()}
          </span>
        )}

        <button
          type="button"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            onToggleTheme(rect.left + rect.width / 2, rect.top + rect.height / 2);
          }}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-500/60 transition font-medium"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>Light</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-sky-500" />
              <span>Dark</span>
            </>
          )}
        </button>
        </div>
      </div>
    </header>
  );
}
