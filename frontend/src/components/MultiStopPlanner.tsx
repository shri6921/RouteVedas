import { useEffect, useState } from 'react';
import { formatDuration, formatDurationCompact } from '../utils/format';
import { API_BASE } from '../api/client';
import { MapPin, Plus, Route, Trash2, Zap } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

interface MultiStopResult {
  waypoints: string[];
  all_feasible: boolean;
  data_source: string;
  total_distance_km: number;
  total_drive_time_min: number;
  total_charging_time_min: number;
  total_waiting_time_min: number;
  total_time_min: number;
  final_soc_pct: number;
  charger_sequence: {
    leg: string;
    name: string;
    power_kw: number;
    arrival_pct?: number;
    departure_pct?: number;
    charge_time_min?: number;
    predicted_wait_min?: number;
    detour_min?: number;
  }[];
  soc_profile: { km: number; soc: number; station?: string }[];
}

interface MultiStopPlannerProps {
  origin?: string;
  destination?: string;
  batteryPct: number;
  capacityKwh: number;
  efficiencyKmPerKwh: number;
  reservePct: number;
  acOn: boolean;
}

export default function MultiStopPlanner({
  origin = 'Pune',
  destination = 'Mumbai',
  batteryPct,
  capacityKwh,
  efficiencyKmPerKwh,
  reservePct,
  acOn,
}: MultiStopPlannerProps) {
  const [waypoints, setWaypoints] = useState<string[]>([origin || 'Pune', destination || 'Mumbai']);
  const [manualOverride, setManualOverride] = useState(false);
  const [newStop, setNewStop] = useState('');
  const [startSoc, setStartSoc] = useState<number>(batteryPct || 25);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<MultiStopResult | null>(null);

  useEffect(() => {
    if (!manualOverride && origin && destination) {
      setWaypoints([origin, destination]);
      setResult(null);
    }
  }, [origin, destination, manualOverride]);

  const runMultiStop = async (pts = waypoints, soc = startSoc) => {
    if (pts.length < 2) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/plan-multistop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          waypoints: pts,
          battery_pct: soc,
          battery_capacity_kwh: capacityKwh,
          efficiency_km_per_kwh: efficiencyKmPerKwh,
          min_reserve_pct: reservePct,
          ac_on: acOn,
          demo_scenario: 'normal',
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || 'Multi-stop planning failed');
      }
      setResult(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to plan multi-stop corridor');
    } finally {
      setLoading(false);
    }
  };

  const legCount = Math.max(1, waypoints.length - 1);

  return (
    <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Route className="w-4 h-4 text-sky-400" />
            Multi-Stop Highway Corridor Planner
          </h3>
          <p className="text-xs text-slate-400">
            Chain waypoints across long corridors; inserts charging stops per leg to stay above {reservePct}% reserve.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const preset = ['Pune', 'Mumbai', 'Surat'];
            setManualOverride(true);
            setWaypoints(preset);
            setStartSoc(25);
            runMultiStop(preset, 25);
          }}
          className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 hover:bg-sky-500/25 text-xs font-semibold transition"
        >
          Highway Demo: Pune → Mumbai → Surat, GJ (25%)
        </button>
      </div>

      {/* Waypoint Editor */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {waypoints.map((wp, idx) => (
          <span
            key={`${wp}-${idx}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950 border border-slate-700 text-slate-200"
          >
            <MapPin className="w-3 h-3 text-emerald-400" />
            {wp}
            {waypoints.length > 2 && (
              <button
                type="button"
                onClick={() => {
                  setManualOverride(true);
                  setWaypoints(waypoints.filter((_, i) => i !== idx));
                }}
                className="text-slate-500 hover:text-rose-400"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}
        <div className="inline-flex items-center gap-1">
          <input
            value={newStop}
            onChange={(e) => setNewStop(e.target.value)}
            placeholder="Add city..."
            className="w-28 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs outline-none focus:border-sky-400"
          />
          <button
            type="button"
            onClick={() => {
              const val = newStop.trim();
              if (!val) return;
              setManualOverride(true);
              setWaypoints([...waypoints, val]);
              setNewStop('');
            }}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        <label className="inline-flex items-center gap-1.5 text-slate-300 ml-auto">
          Start SOC %
          <input
            type="number"
            min={5}
            max={100}
            value={startSoc}
            onChange={(e) => setStartSoc(+e.target.value)}
            className="w-16 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white"
          />
        </label>
        <button
          type="button"
          onClick={() => runMultiStop()}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 transition disabled:opacity-60"
        >
          {loading ? 'Planning...' : `Plan (${legCount} ${legCount === 1 ? 'leg' : 'legs'})`}
        </button>
      </div>

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-3 pt-1">
          <div className="text-xs text-slate-300">
            Active corridor: <b className="text-white">{result.waypoints.join(' → ')}</b>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Total Distance</div>
              <div className="text-sm font-bold text-white">{result.total_distance_km.toFixed(1)} km</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Drive Time</div>
              <div className="text-sm font-bold text-white">{formatDuration(result.total_drive_time_min)}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Charge + Wait</div>
              <div className="text-sm font-bold text-amber-300">
                {formatDurationCompact(result.total_charging_time_min)} + {formatDurationCompact(result.total_waiting_time_min)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Total Trip ETA</div>
              <div className="text-sm font-bold text-sky-400">{formatDuration(result.total_time_min)}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Final SOC ({result.data_source})</div>
              <div className={`text-sm font-bold ${result.all_feasible ? 'text-emerald-400' : 'text-rose-400'}`}>
                {result.final_soc_pct.toFixed(1)}% {result.all_feasible ? '✓' : '⚠'}
              </div>
            </div>
          </div>

          {result.soc_profile.length > 1 && (
            <div className="h-44 w-full bg-slate-950 rounded-lg border border-slate-800 p-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={result.soc_profile}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="km" stroke="#94a3b8" fontSize={11} unit=" km" />
                  <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '11px' }} />
                  <ReferenceLine
                    y={reservePct}
                    stroke="#f43f5e"
                    strokeDasharray="4 4"
                    label={{ value: `Reserve ${reservePct}%`, fill: '#fda4af', fontSize: 10 }}
                  />
                  <Area type="monotone" dataKey="soc" stroke="#10b981" fill="#10b981" fillOpacity={0.2} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          {result.charger_sequence.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                Planned Charger Sequence ({result.charger_sequence.length}{' '}
                {result.charger_sequence.length === 1 ? 'stop' : 'stops'})
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                {result.charger_sequence.map((st, idx) => (
                  <div key={`${st.name}-${idx}`} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-0.5">
                    <div className="font-semibold text-white">
                      {idx + 1}. {st.name} ({st.power_kw} kW)
                    </div>
                    <div className="text-[11px] text-slate-400">{st.leg}</div>
                    <div className="text-[11px] text-amber-300">
                      {st.arrival_pct ?? '—'}% → {st.departure_pct ?? '—'}% · {formatDurationCompact(st.charge_time_min)} charge +{' '}
                      {formatDurationCompact(st.predicted_wait_min)} wait
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
