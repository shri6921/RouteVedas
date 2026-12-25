import { AlertTriangle, CheckCircle2, Clock, Route, ShieldAlert, Zap } from 'lucide-react';
import { RouteOption } from '../types/route';
import { formatDuration, formatDurationCompact } from '../utils/format';

interface NaiveVsRouteVedasProps {
  routes: RouteOption[];
  recommendedRouteId: string;
  startBatteryPct: number;
  reservePct: number;
  optimizationObjective?: string;
}

export default function NaiveVsRouteVedas({
  routes,
  recommendedRouteId,
  startBatteryPct,
  reservePct,
  optimizationObjective,
}: NaiveVsRouteVedasProps) {
  if (!routes || routes.length === 0) return null;

  // Naive planner picks the route with the lowest drive_time_min, ignoring charging stops.
  const naiveRoute = routes.reduce((fastest, r) =>
    r.drive_time_min < fastest.drive_time_min ? r : fastest
  );
  const naiveArrivalPct = startBatteryPct - naiveRoute.battery_used_pct;
  const reserveDeficitPct = Math.max(0, reservePct - naiveArrivalPct);
  const naiveBelowReserve = naiveArrivalPct < reservePct;

  const recommended =
    routes.find((r) => r.id === recommendedRouteId) ||
    routes.find((r) => r.is_recommended) ||
    routes[0];
  const recStop = recommended.charging_stops[0];
  const recNeedsCharging = recommended.charging_stops.length > 0;

  // ONLY evaluate busy/long-wait stations when the naive route actually needs a charging stop!
  // On a direct feasible trip (arrival >= reserve), neither planner hits a busy charger.
  const corridorStations = naiveBelowReserve ? naiveRoute.nearby_stations || [] : [];
  const busyStation = naiveBelowReserve
    ? corridorStations.find((s) => s.available_ports === 0 || s.predicted_wait_min > 15)
    : undefined;
  const naiveLongWait = busyStation ? busyStation.predicted_wait_min > 15 : false;
  const naiveZeroPorts = busyStation ? busyStation.available_ports === 0 : false;
  const naiveHasIssue = naiveBelowReserve;

  const advantageSummary = (() => {
    if (!naiveBelowReserve && !recNeedsCharging) {
      return `Direct trip is feasible above ${reservePct}% reserve with 0 charging stops (${recommended.arrival_battery_pct.toFixed(1)}% arrival SOC).`;
    }
    const parts: string[] = [];
    if (naiveBelowReserve) {
      parts.push(`Naive route fails reserve by ${reserveDeficitPct.toFixed(1)}%`);
    }
    if (busyStation && (naiveLongWait || naiveZeroPorts)) {
      parts.push(
        `hits ${busyStation.name} (${busyStation.predicted_wait_min.toFixed(1)} min wait, ${busyStation.available_ports}/${busyStation.total_ports} free)`
      );
    }
    if (recStop) {
      return `${parts.join(' / ')}; RouteVedas picks ${recStop.name} with ${recStop.predicted_wait_min.toFixed(1)} min ML wait, adding ${(recStop.detour_min ?? 0).toFixed(1)} min detour.`;
    }
    return `${parts.join(' / ')}; RouteVedas selects the safest feasible option with ${recommended.arrival_battery_pct.toFixed(1)}% arrival SOC.`;
  })();

  const objectiveLine =
    optimizationObjective ||
    'minimize total_time = drive_time + detour_time + charging_time + predicted_wait_time (subject to SOC >= min_reserve and station power constraints)';

  return (
    <div className="naive-comparison-panel p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-white flex items-center gap-2">
          <Route className="w-4 h-4 text-emerald-400" />
          Normal Planner vs. RouteVedas
        </h3>
        <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-950 border border-slate-700 text-slate-300">
          Same-Scenario Comparison
        </span>
      </div>

      <div className="grid md:grid-cols-2 gap-4 text-xs">
        {/* Normal / Naive Planner Card */}
        <div
          className={`naive-planner-card rounded-xl border overflow-hidden ${
            naiveHasIssue
              ? 'bg-rose-500/10 border-rose-500/40 text-rose-100'
              : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-100'
          }`}
        >
          <div
            className={`px-4 py-2 text-[11px] font-bold uppercase tracking-wide flex items-center gap-1.5 ${
              naiveHasIssue ? 'bg-rose-500/25 text-rose-200' : 'bg-emerald-500/25 text-emerald-200'
            }`}
          >
            {naiveHasIssue ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{naiveHasIssue ? 'Naive: Infeasible / Long Wait' : 'Naive: Feasible Direct Trip'}</span>
          </div>
          <div className="p-4 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {naiveBelowReserve && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 border border-rose-400/40 text-rose-200">
                  <ShieldAlert className="w-3 h-3" />
                  Below Reserve (-{reserveDeficitPct.toFixed(1)}%)
                </span>
              )}
              {naiveLongWait && busyStation && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 border border-amber-400/40 text-amber-200">
                  <Clock className="w-3 h-3" />
                  Long Wait ({formatDuration(busyStation.predicted_wait_min)})
                </span>
              )}
              {naiveZeroPorts && busyStation && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 border border-rose-400/40 text-rose-200">
                  Busy: 0/{busyStation.total_ports} ports free
                </span>
              )}
              {!naiveHasIssue && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">
                  Within Reserve · 0 Stops Needed
                </span>
              )}
            </div>

            <p className="text-sm leading-relaxed font-medium">
              {naiveBelowReserve
                ? `Leaves you at ${naiveArrivalPct.toFixed(1)}% (below your ${reservePct}% reserve).`
                : `Trip completes directly at ${naiveArrivalPct.toFixed(1)}% (above your ${reservePct}% reserve).`}
            </p>
            <div className="text-[11px] opacity-80">
              {naiveRoute.name} · Drive time {formatDuration(naiveRoute.drive_time_min)} · No charging planned
            </div>
          </div>
        </div>

        {/* RouteVedas Recommended Route Card */}
        <div
          className={`routevedas-planner-card rounded-xl border overflow-hidden ${
            recommended.is_feasible
              ? 'bg-slate-950 border-emerald-500/50 text-slate-200'
              : 'bg-rose-500/10 border-rose-500/40 text-rose-100'
          }`}
        >
          <div
            className={`px-4 py-2 text-[11px] font-bold uppercase tracking-wide flex items-center gap-1.5 ${
              recommended.is_feasible
                ? 'bg-emerald-500/25 text-emerald-300'
                : 'bg-rose-500/25 text-rose-200'
            }`}
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>
              {recommended.is_feasible
                ? recNeedsCharging
                  ? 'RouteVedas: Feasible / Optimal Stop'
                  : 'RouteVedas: Feasible Direct Route'
                : 'RouteVedas: Not Feasible at Current SOC'}
            </span>
          </div>
          <div className="p-4 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] text-slate-400">Charging Stops</div>
                <div className="text-sm font-bold text-white">{recommended.charging_stops.length}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] text-slate-400">Arrival SOC</div>
                <div className={`text-sm font-bold ${recommended.is_feasible ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {recommended.arrival_battery_pct.toFixed(1)}%
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] text-slate-400">Total Time</div>
                <div className="text-sm font-bold text-white">{formatDuration(recommended.total_time_min)}</div>
              </div>
            </div>
            <div className="text-xs text-slate-300">
              {recNeedsCharging
                ? `Stops: ${recommended.charging_stops.map((s) => `${s.name} (${formatDurationCompact(s.predicted_wait_min)} wait)`).join(', ')}`
                : recommended.is_feasible
                ? 'No charging required — safely above reserve floor.'
                : 'Nearest reachable charger suggested above.'}
            </div>
            {recNeedsCharging && recStop?.rejected_reason && (
              <div className="inline-flex flex-wrap items-center gap-1 text-[10px] font-medium text-amber-200 bg-amber-500/15 border border-amber-500/35 rounded-full px-2.5 py-0.5">
                {recStop.rejected_reason}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200">
        <span className="font-semibold text-emerald-400">Quantified advantage: </span>
        {advantageSummary}
      </div>

      <p className="text-[11px] text-slate-400 font-mono bg-slate-950/60 border border-slate-800/80 rounded px-3 py-1.5 break-words">
        {objectiveLine}
      </p>
    </div>
  );
}
