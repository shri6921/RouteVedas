import { Wifi, WifiOff } from 'lucide-react';

interface HeaderProps {
  title: string;
  description: string;
  apiOnline: boolean;
  demoScenario: string;
}

export default function Header({ title, description, apiOnline, demoScenario }: HeaderProps) {
  return (
    <header className="px-6 py-4 border-b border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-lg font-semibold text-white">{title}</h1>
        <p className="text-xs text-slate-400">{description}</p>
      </div>

      <div className="flex items-center gap-3 text-xs">
        {demoScenario !== 'normal' && (
          <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 font-medium">
            SIMULATED SCENARIO: {demoScenario.replace('_', ' ').toUpperCase()}
          </span>
        )}
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-medium ${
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
