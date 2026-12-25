import { useMemo, useState } from 'react';
import { Clock, Download, MapPin, Navigation, Search, Trash2, User } from 'lucide-react';
import { AuthUser, JourneyRecord } from '../api/client';
import { formatDuration } from '../utils/format';

interface HistoryViewProps {
  user: AuthUser | null;
  journeys: JourneyRecord[];
  onOpenAuth: () => void;
  onReplayJourney: (journey: JourneyRecord) => void;
  onDeleteJourney: (id: number) => void;
}

export default function HistoryView({
  user,
  journeys,
  onOpenAuth,
  onReplayJourney,
  onDeleteJourney,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'live' | 'simulated' | 'planned'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return journeys.filter((j) => {
      if (filter !== 'all' && j.mode !== filter) return false;
      if (q && !`${j.title} ${j.origin} ${j.destination} ${j.notes}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [journeys, query, filter]);

  const safeNum = (v: unknown, digits: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(digits) : '0';
  };

  const exportCsv = () => {
    const head = ['Title', 'Mode', 'Distance (km)', 'Duration (min)', 'Energy (kWh)', 'CO2 Saved (kg)', 'Date'];
    const rows = journeys.map((j) => {
      const dt = j.created_at ? new Date(j.created_at) : null;
      const dateStr = dt && !Number.isNaN(dt.getTime()) ? dt.toLocaleString() : 'N/A';
      return [
        `"${String(j.title || 'Untitled').replace(/"/g, '""')}"`,
        j.mode || 'planned',
        safeNum(j.distance_km, 1),
        safeNum(j.duration_min, 1),
        safeNum(j.energy_kwh, 2),
        safeNum(j.co2_saved_kg, 1),
        `"${dateStr}"`,
      ];
    });
    const csv = [head.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'routevedas-journey-history.csv';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!user) {
    return (
      <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-4 max-w-lg mx-auto my-8">
        <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto">
          <User className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-white">Sign in to view your Journey History</h3>
        <p className="text-xs text-slate-400 leading-relaxed">
          Save planned EV routes, live GPS tracks, and simulated demo journeys to your personal SQLite history with one-click map replay and CSV export.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition"
        >
          Sign In / Try Demo Account
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved journeys..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs outline-none focus:border-emerald-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(['all', 'live', 'simulated', 'planned'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg font-semibold capitalize transition ${
                filter === f
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-950 border border-slate-700 text-slate-300 hover:border-slate-600'
              }`}
            >
              {f}
            </button>
          ))}
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 rounded-xl bg-slate-900 border border-dashed border-slate-700 text-center text-xs text-slate-400">
          No journeys saved yet. Go to <strong>Journey Planner</strong> and save a route or record a Live GPS / Demo Live trip!
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((j) => (
            <div key={j.id} className="p-5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-white text-sm">{j.title}</h4>
                  <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                    <Clock className="w-3 h-3" />
                    {new Date(j.created_at).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                    j.mode === 'live'
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : j.mode === 'simulated'
                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {j.mode}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2 rounded bg-slate-950 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Distance</div>
                  <div className="font-semibold text-white">{j.distance_km.toFixed(1)} km</div>
                </div>
                <div className="p-2 rounded bg-slate-950 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Duration</div>
                  <div className="font-semibold text-white">{formatDuration(j.duration_min)}</div>
                </div>
                <div className="p-2 rounded bg-slate-950 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">CO₂ Saved</div>
                  <div className="font-semibold text-emerald-400">{j.co2_saved_kg.toFixed(1)} kg</div>
                </div>
              </div>

              {j.notes && <p className="text-[11px] text-slate-400 leading-relaxed">{j.notes}</p>}

              <div className="flex items-center gap-2 mt-auto pt-1">
                <button
                  type="button"
                  onClick={() => onReplayJourney(j)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-semibold transition"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Replay Route
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteJourney(j.id)}
                  title="Delete journey"
                  className="p-2 rounded-lg bg-slate-950 hover:bg-rose-500/20 border border-slate-800 text-slate-400 hover:text-rose-300 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {j.origin && (
                <div className="text-[10px] text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> {j.origin} → {j.destination || 'End'}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
