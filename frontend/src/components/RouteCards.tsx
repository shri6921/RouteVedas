import { RouteOption } from '../types/route';

interface RouteCardsProps {
  routes: RouteOption[];
  selectedRouteId: string | null;
  onSelect: (id: string) => void;
}

export default function RouteCards({ routes, selectedRouteId, onSelect }: RouteCardsProps) {
  return (
    <div className="grid md:grid-cols-3 gap-4">
      {routes.map((r) => {
        const isSelected = r.id === selectedRouteId;
        const delay = r.traffic_delay_min ?? 0;
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => onSelect(r.id)}
            className={`text-left p-4 rounded-xl border transition space-y-3 ${
              isSelected
                ? 'bg-slate-900 border-emerald-500 ring-1 ring-emerald-500/40 shadow-lg'
                : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-sm text-white">{r.name}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {delay > 0 ? `+${delay} min live traffic delay` : 'Smooth live traffic'}
                </div>
              </div>
              <div className="flex flex-wrap gap-1 justify-end">
                {r.is_recommended && r.is_feasible && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500 text-slate-950">
                    Recommended
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                    !r.is_feasible
                      ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                      : r.charging_stops.length > 0
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  }`}
                >
                  {!r.is_feasible ? 'Infeasible' : r.charging_stops.length > 0 ? 'Requires Charging' : 'Feasible'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-y-1.5 text-xs">
              <span className="text-slate-400">Distance</span>
              <span className="text-right font-medium text-white">{r.distance_km} km</span>
              <span className="text-slate-400">Drive / Total</span>
              <span className="text-right font-medium text-white">{r.drive_time_min} / {r.total_time_min} min</span>
              <span className="text-slate-400">Energy (ML)</span>
              <span className="text-right font-medium text-sky-400">{r.predicted_energy_kwh} kWh</span>
              <span className="text-slate-400">Charge + Wait</span>
              <span className="text-right font-medium text-amber-300">{r.charging_time_min} + {r.waiting_time_min} min</span>
              <span className="text-slate-400">Arrival Battery</span>
              <span className="text-right font-semibold text-emerald-400">{r.arrival_battery_pct}%</span>
              <span className="text-slate-400">Score</span>
              <span className="text-right font-bold text-white">{r.optimization_score}/100</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
