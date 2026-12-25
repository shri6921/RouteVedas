import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { RouteOption } from '../types/route';

interface BatteryPanelProps {
  route: RouteOption;
  batteryPct: number;
  capacityKwh: number;
  reservePct: number;
}

export default function BatteryPanel({ route, batteryPct, capacityKwh, reservePct }: BatteryPanelProps) {
  const startKwh = +(capacityKwh * (batteryPct / 100)).toFixed(1);
  const reserveKwh = +(capacityKwh * (reservePct / 100)).toFixed(1);
  const addedKwh = +(route.energy_added_kwh ?? 0).toFixed(1);
  const arrivalKwh = +Math.max(0, startKwh - route.predicted_energy_kwh + addedKwh).toFixed(1);

  const barColor = !route.is_feasible
    ? 'bg-rose-500'
    : route.arrival_battery_pct <= reservePct + 5
    ? 'bg-amber-400'
    : 'bg-emerald-500';

  return (
    <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">EV Battery Intelligence ({route.name})</h3>
        <span className="text-xs font-semibold text-slate-300">
          {batteryPct}% → {route.arrival_battery_pct}%
        </span>
      </div>

      <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden">
        <div
          className={`h-full ${barColor} transition-all`}
          style={{ width: `${Math.max(0, Math.min(100, route.arrival_battery_pct))}%` }}
        />
      </div>

      {!route.is_feasible && (
        <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
          ⚠️ Insufficient battery range: arrival SoC ({route.arrival_battery_pct}%) violates your {reservePct}% reserve. Increase starting battery or select an alternative route.
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-slate-400">Starting Energy</div>
          <div className="font-semibold text-white">{startKwh} kWh</div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-slate-400">Reserve Floor</div>
          <div className="font-semibold text-amber-300">{reserveKwh} kWh ({reservePct}%)</div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-slate-400">ML Predicted Draw</div>
          <div className="font-semibold text-sky-400">{route.predicted_energy_kwh} kWh</div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-slate-400">Arrival Energy</div>
          <div className="font-semibold text-emerald-400">{arrivalKwh} kWh</div>
        </div>
      </div>

      <div className="h-40 w-full pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={
              route.soc_profile && route.soc_profile.length > 2
                ? route.soc_profile
                : [
                    { km: 0, soc: batteryPct },
                    ...route.charging_stops.flatMap((s, i) => {
                      const stopKm = Math.round(s.route_km ?? (route.distance_km / (route.charging_stops.length + 1)) * (i + 1));
                      return [
                        { km: stopKm, soc: s.arrival_pct ?? batteryPct },
                        { km: stopKm + 1, soc: s.departure_pct ?? 85 },
                      ];
                    }),
                    { km: Math.round(route.distance_km), soc: route.arrival_battery_pct },
                  ]
            }
          >
            <XAxis dataKey="km" stroke="#94a3b8" fontSize={10} unit=" km" />
            <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={10} unit="%" />
            <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '11px' }} />
            <ReferenceLine y={reservePct} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: `${reservePct}% Reserve`, fill: '#f59e0b', fontSize: 10 }} />
            <Line type="monotone" dataKey="soc" name="Battery %" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
