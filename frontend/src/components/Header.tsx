import { useState } from 'react';
import { Info, Moon, RefreshCw, Sun, Wifi, WifiOff, X } from 'lucide-react';
import { API_BASE } from '../api/client';

interface HeaderProps {
  title: string;
  description: string;
  apiOnline: boolean;
  apiLatencyMs?: number | null;
  liveTrafficEnabled?: boolean;
  demoScenario: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onRetryApi?: () => void;
}

export default function Header({
  title,
  description,
  apiOnline,
  apiLatencyMs,
  liveTrafficEnabled,
  demoScenario,
  theme,
  onToggleTheme,
  onRetryApi,
}: HeaderProps) {
  const [showApiInfo, setShowApiInfo] = useState(false);

  return (
    <header className="px-5 py-3.5 border-b border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-4 relative z-30">
      <div>
        <h1 className="text-lg font-semibold text-white">{title}</h1>
        <p className="text-xs text-slate-400">{description}</p>
      </div>

      <div className="flex items-center gap-2.5 text-xs relative">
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

        <div className="relative flex items-center">
          <div
            className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-lg border font-medium ${
              apiOnline
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
            }`}
          >
            {apiOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{apiOnline ? 'API Connected' : 'API Offline'}</span>
            <button
              type="button"
              onClick={() => setShowApiInfo((v) => !v)}
              aria-label="API connection details"
              title="Click for API connection info"
              className={`ml-0.5 p-0.5 rounded-full transition ${
                apiOnline
                  ? 'hover:bg-emerald-500/20 text-emerald-300'
                  : 'hover:bg-rose-500/20 text-rose-300'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
            </button>
          </div>

          {showApiInfo && (
            <div className="absolute right-0 top-11 w-80 rounded-xl border border-slate-700 bg-slate-900 shadow-2xl p-3.5 text-xs text-slate-200 z-50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  {apiOnline ? (
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 text-rose-400" />
                  )}
                  {apiOnline ? 'Backend API Connected' : 'Backend API Offline'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowApiInfo(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-slate-300 leading-relaxed">
                {apiOnline
                  ? 'FastAPI server is running and serving ML energy predictions, OpenChargeMap chargers, OSRM/TomTom routes, and Open-Meteo weather.'
                  : 'The frontend cannot reach the FastAPI backend yet. Make sure Terminal 1 is running uvicorn on port 8000.'}
              </p>

              <div className="rounded-lg bg-slate-950 border border-slate-800 p-2 space-y-1 text-[11px]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Endpoint</span>
                  <span className="font-mono text-slate-200 truncate">{API_BASE}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Latency</span>
                  <span className="text-slate-200">{apiLatencyMs != null ? `${apiLatencyMs} ms` : '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Live Traffic</span>
                  <span className="text-slate-200">{liveTrafficEnabled ? 'TomTom Live' : 'OSRM / Simulated'}</span>
                </div>
              </div>

              {!apiOnline && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2 text-[11px] text-rose-200 font-mono">
                  cd backend &amp;&amp; uvicorn app.main:app --reload --port 8000
                </div>
              )}

              {onRetryApi && (
                <button
                  type="button"
                  onClick={onRetryApi}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {apiOnline ? 'Refresh Status' : 'Retry Connection'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
