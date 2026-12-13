import { useEffect, useState } from 'react';
import { planRoute } from './api/client';
import { RoutePlanResponse } from './types/route';
import MapView from './components/MapView';
import ComparisonChart from './components/ComparisonChart';
import DemoSelector from './components/DemoSelector';
import Sidebar, { NavPage } from './components/Sidebar';
import Header from './components/Header';
import RouteCards from './components/RouteCards';
import BatteryPanel from './components/BatteryPanel';
import AnalyticsView from './components/AnalyticsView';

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('planner');
  const [apiOnline, setApiOnline] = useState(false);

  useEffect(() => {
    fetch('https://routevedas.onrender.com/api/health')
      .then((r) => setApiOnline(r.ok))
      .catch(() => setApiOnline(false));
  }, []);

  const [origin, setOrigin] = useState('Pune');
  const [destination, setDestination] = useState('Mumbai');
  const [batteryPct, setBatteryPct] = useState(80);
  const [capacity, setCapacity] = useState(60);
  const [efficiency, setEfficiency] = useState(6);
  const [reservePct, setReservePct] = useState(15);
  const [trafficLevel, setTrafficLevel] = useState('medium');
  const [acOn, setAcOn] = useState(false);
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [scenario, setScenario] = useState('normal');
  const [plan, setPlan] = useState<RoutePlanResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [originSug, setOriginSug] = useState<{ name: string }[]>([]);
  const [destSug, setDestSug] = useState<{ name: string }[]>([]);

  const fetchSuggestions = async (q: string, setter: (v: { name: string }[]) => void) => {
    if (q.trim().length < 2) {
      setter([]);
      return;
    }
    try {
      const res = await fetch(`https://routevedas.onrender.com/api/suggest?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setter(data.suggestions || []);
    } catch {
      setter([]);
    }
  };

  const runPlan = async (sc = scenario, pct = batteryPct, excl = excludedIds) => {
    if (loading) return;
    if (!origin.trim() || !destination.trim()) {
      setError('Please enter both origin and destination.');
      setPlan(null);
      return;
    }
    if (origin.trim().toLowerCase() === destination.trim().toLowerCase()) {
      setError('Origin and destination cannot be the same.');
      setPlan(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await planRoute({
        origin,
        destination,
        battery_pct: pct,
        battery_capacity_kwh: capacity,
        efficiency_km_per_kwh: efficiency,
        min_reserve_pct: reservePct,
        temperature_c: 28,
        traffic_level: trafficLevel,
        ac_on: acOn,
        excluded_station_ids: excl,
        demo_scenario: sc,
      });
      setPlan(data);
      setSelectedRouteId(data.recommended_route_id);
    } catch (err: unknown) {
      setPlan(null);
      setSelectedRouteId(null);
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runPlan();
  };

  const PAGE_META: Record<NavPage, { title: string; desc: string }> = {
    overview: { title: 'Platform Overview', desc: 'Intelligent journeys. Smarter energy. Better routes.' },
    planner: { title: 'Journey Planner', desc: 'Plan battery-feasible EV routes with live OpenRouteService & OpenChargeMap data.' },
    stations: { title: 'Charging Stations', desc: 'Real OpenChargeMap station records paired with simulated queue telemetry.' },
    analytics: { title: 'AI & ML Analytics', desc: 'Scikit-learn RandomForest evaluation metrics vs. baseline.' },
    about: { title: 'About EV SmartRoute AI', desc: 'Architecture, data sources, and transparency.' },
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          title={PAGE_META[activePage].title}
          description={PAGE_META[activePage].desc}
          apiOnline={apiOnline}
          demoScenario={scenario}
        />

        <main className="flex-1 p-6 space-y-6 max-w-7xl w-full mx-auto">
          {error && <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm">{error}</div>}

          {activePage === 'overview' && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-3 gap-4">
                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-xs text-slate-400">Backend API Status</div>
                  <div className="text-lg font-semibold text-white mt-1">{apiOnline ? 'Connected (Port 8002)' : 'Offline'}</div>
                </div>
                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-xs text-slate-400">Stations in Last Search</div>
                  <div className="text-lg font-semibold text-emerald-400 mt-1">
                    {plan ? (plan.routes.find((r) => r.id === selectedRouteId)?.charging_stops.length ?? 0) : 'No journey planned yet'}
                  </div>
                </div>
                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-xs text-slate-400">Last Planned Route</div>
                  <div className="text-lg font-semibold text-white mt-1">
                    {plan ? `${origin} → ${destination}` : 'None'}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setActivePage('planner')}
                className="px-5 py-2.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 transition"
              >
                Open Journey Planner
              </button>
            </div>
          )}

          {activePage === 'analytics' && <AnalyticsView />}

          {activePage === 'about' && (
            <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-sm text-slate-300">
              <h2 className="text-base font-semibold text-white">EV SmartRoute AI — Data Transparency</h2>
              <p><strong>Real APIs:</strong> OpenRouteService (roads & elevation), OpenChargeMap (station locations & kW), Open-Meteo (live temperature).</p>
              <p><strong>Machine Learning:</strong> Two Scikit-learn RandomForestRegressor models trained on reproducible synthetic datasets, evaluated with MAE, RMSE, and R².</p>
              <p><strong>Simulated Data:</strong> Live charger port occupancy, queue length, and traffic density multipliers are explicitly labelled as simulated.</p>
            </div>
          )}

          {activePage === 'stations' && (
            <div className="space-y-4">
              {!plan ? (
                <div className="p-8 rounded-xl bg-slate-900 border border-slate-800 text-center text-sm text-slate-400">
                  Plan a journey first to inspect discovered OpenChargeMap stations along your route.
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {(plan.routes.find((r) => r.id === selectedRouteId)?.charging_stops || []).map((s) => (
                    <div key={s.id} className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="font-semibold text-white">{s.name}</div>
                          <div className="text-xs text-slate-400">Lat {s.lat.toFixed(4)}, Lon {s.lon.toFixed(4)}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          {s.power_kw} kW
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="p-2 rounded bg-slate-950 border border-slate-800">
                          <div className="text-slate-400">Ports (Sim)</div>
                          <div className="font-semibold text-white">{s.available_ports}/{s.total_ports}</div>
                        </div>
                        <div className="p-2 rounded bg-slate-950 border border-slate-800">
                          <div className="text-slate-400">Queue (Sim)</div>
                          <div className="font-semibold text-white">{s.queue_length}</div>
                        </div>
                        <div className="p-2 rounded bg-slate-950 border border-slate-800">
                          <div className="text-slate-400">ML Wait</div>
                          <div className="font-semibold text-amber-300">{s.predicted_wait_min} min</div>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        <span className="text-emerald-400 font-medium">REAL:</span> Station location/kW (OpenChargeMap) ·{' '}
                        <span className="text-amber-300 font-medium">SIMULATED:</span> Port occupancy & queue
                      </div>
                    </div>
                  ))}
                  {(plan.routes.find((r) => r.id === selectedRouteId)?.charging_stops || []).length === 0 && (
                    <div className="md:col-span-2 p-6 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-400">
                      {plan.routes.find((r) => r.id === selectedRouteId)?.is_feasible === false
                        ? 'Route is INFEASIBLE: Insufficient battery range and no reachable charging stations found along this corridor.'
                        : 'No charging stops required for this route—your EV completes the journey within safe battery reserve.'}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activePage === 'planner' && (
            <>
              <div className="flex justify-end">
                <DemoSelector
                  activeScenario={scenario}
                  onSelect={(sc, pct) => {
                    setScenario(sc);
                    setBatteryPct(pct);
                    if (origin && destination) runPlan(sc, pct);
                  }}
                />
              </div>
              <div className="grid lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-4 p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <h2 className="font-bold text-white">Journey Planner</h2>
          <div className="relative">
            <input
              value={origin}
              onChange={(e) => {
                setOrigin(e.target.value);
                fetchSuggestions(e.target.value, setOriginSug);
              }}
              placeholder="Origin (e.g. Pune, Jalna, Nanded)"
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
              required
            />
            {originSug.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 bg-slate-950 border border-slate-700 rounded-lg shadow-xl z-50 max-h-40 overflow-y-auto">
                {originSug.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setOrigin(s.name);
                      setOriginSug([]);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 border-b border-slate-800/60 last:border-0"
                  >
                    📍 {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const tmp = origin;
                setOrigin(destination);
                setDestination(tmp);
              }}
              className="text-xs text-emerald-400 hover:text-emerald-300 font-medium"
            >
              ⇅ Swap Origin & Destination
            </button>
          </div>
          <div className="relative">
            <input
              value={destination}
              onChange={(e) => {
                setDestination(e.target.value);
                fetchSuggestions(e.target.value, setDestSug);
              }}
              placeholder="Destination (e.g. Mumbai, Bengaluru)"
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
              required
            />
            {destSug.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 bg-slate-950 border border-slate-700 rounded-lg shadow-xl z-50 max-h-40 overflow-y-auto">
                {destSug.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setDestination(s.name);
                      setDestSug([]);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 border-b border-slate-800/60 last:border-0"
                  >
                    📍 {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label>Battery %<input type="number" value={batteryPct} onChange={(e) => setBatteryPct(+e.target.value)} className="w-full mt-1 px-2 py-1.5 rounded bg-slate-950 border border-slate-700" /></label>
            <label>Capacity (kWh)<input type="number" value={capacity} onChange={(e) => setCapacity(+e.target.value)} className="w-full mt-1 px-2 py-1.5 rounded bg-slate-950 border border-slate-700" /></label>
            <label>Efficiency (km/kWh)<input type="number" value={efficiency} onChange={(e) => setEfficiency(+e.target.value)} className="w-full mt-1 px-2 py-1.5 rounded bg-slate-950 border border-slate-700" /></label>
            <label>Min Reserve %<input type="number" value={reservePct} onChange={(e) => setReservePct(+e.target.value)} className="w-full mt-1 px-2 py-1.5 rounded bg-slate-950 border border-slate-700" /></label>
          </div>
          <label className="block text-xs">
            EV Vehicle Preset
            <select
              onChange={(e) => {
                const presets: Record<string, [number, number]> = {
                  demo: [60, 6],
                  nexon: [45, 6.8],
                  zs: [50.3, 6.5],
                  ioniq: [72.6, 6.2],
                };
                const p = presets[e.target.value];
                if (p) {
                  setCapacity(p[0]);
                  setEfficiency(p[1]);
                }
              }}
              className="w-full mt-1 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-sm"
            >
              <option value="demo">Hackathon Demo EV (60 kWh, 6 km/kWh)</option>
              <option value="nexon">Tata Nexon EV LR (45 kWh, 6.8 km/kWh)</option>
              <option value="zs">MG ZS EV (50.3 kWh, 6.5 km/kWh)</option>
              <option value="ioniq">Hyundai Ioniq 5 (72.6 kWh, 6.2 km/kWh)</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" checked={acOn} onChange={(e) => setAcOn(e.target.checked)} className="accent-emerald-500" />
            Cabin AC / Climate Load (+8% energy)
          </label>
          <label className="block text-xs">
            Simulated Traffic
            <select
              value={trafficLevel}
              onChange={(e) => setTrafficLevel(e.target.value)}
              className="w-full mt-1 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-sm"
            >
              <option value="low">Low Traffic (Simulated)</option>
              <option value="medium">Medium Traffic (Simulated)</option>
              <option value="high">High Traffic (Simulated)</option>
            </select>
          </label>
          <button type="submit" disabled={loading} className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm">
            {loading ? 'Optimizing...' : 'Find Optimal EV Route'}
          </button>

          {plan && (
            <div className="pt-3 border-t border-slate-800 text-xs space-y-2">
              <div className="font-bold text-emerald-400">AI Explanation:</div>
              {plan.explanation.map((line, i) => <div key={i}>• {line}</div>)}
              {(() => {
                const rec = plan.routes.find((r) => r.is_recommended);
                if (!rec) return null;
                return (
                  <>
                    {rec.charging_stops.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 space-y-1">
                        <div className="flex justify-between items-center">
                          <span className="font-semibold">⚡ Charging Stops ({rec.charging_stops.length}):</span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextExcl = [...excludedIds, rec.charging_stops[0].id];
                              setExcludedIds(nextExcl);
                              runPlan(scenario, batteryPct, nextExcl);
                            }}
                            className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] hover:bg-rose-500/30"
                          >
                            Charger Unavailable? Replan
                          </button>
                        </div>
                        {rec.charging_stops.map((st, idx) => (
                          <div key={st.id} className="text-[11px]">
                            {idx + 1}. {st.name} (@ {st.route_km ?? '—'} km) · {st.arrival_pct ?? '—'}% → {st.departure_pct ?? '—'}% · Charge {st.charge_time_min ?? '—'}m + Wait {st.predicted_wait_min}m
                          </div>
                        ))}
                      </div>
                    )}
                    {rec.districts_passed && rec.districts_passed.length > 0 && (
                      <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                        🛣️ <strong>Districts Passed:</strong> {rec.districts_passed.join(' → ')}
                      </div>
                    )}
                    {rec.warnings.map((w, idx) => (
                      <div key={idx} className="text-slate-400">ℹ️ {w}</div>
                    ))}
                  </>
                );
              })()}
            </div>
          )}
        </form>

        <div className="lg:col-span-8 space-y-6">
          <MapView plan={plan} selectedRouteId={selectedRouteId} onSelectRoute={setSelectedRouteId} />
          {plan && (
            <>
              <RouteCards
                routes={plan.routes}
                selectedRouteId={selectedRouteId}
                onSelect={setSelectedRouteId}
              />
              {(() => {
                const active = plan.routes.find((r) => r.id === selectedRouteId) || plan.routes[0];
                return active ? (
                  <BatteryPanel
                    route={active}
                    batteryPct={batteryPct}
                    capacityKwh={capacity}
                    reservePct={reservePct}
                  />
                ) : null;
              })()}
              <ComparisonChart routes={plan.routes} />
            </>
          )}
        </div>
      </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
