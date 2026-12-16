import { Moon, Sun, Wifi, WifiOff } from 'lucide-react';

interface HeaderProps {
  title: string;
  description: string;
  apiOnline: boolean;
  demoScenario: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export default function Header({
  title,
  description,
  apiOnline,
  demoScenario,
  theme,
  onToggleTheme,
}: HeaderProps) {
  return (
    <header className="px-5 py-3.5 border-b border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-lg font-semibold text-white">{title}</h1>
        <p className="text-xs text-slate-400">{description}</p>
      </div>

      <div className="flex items-center gap-2.5 text-xs">
        {demoScenario !== 'normal' && (
          <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 font-medium">
            SIMULATED: {demoScenario.replace('_', ' ').toUpperCase()}
          </span>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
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

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium ${
            apiOnline
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          {apiOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          {apiOnline ? 'API Connected' : 'API Offline'}
        </span>
      </div>
    </header>
  );
}
