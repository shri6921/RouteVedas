import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  BatteryCharging,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  MapPin,
  Navigation,
  SlidersHorizontal,
  Zap,
  ExternalLink,
  Leaf,
  CheckCircle2,
} from 'lucide-react';
import {
  checkHealth,
  fetchConfig,
  fetchNearbyStations,
  fetchSuggestionsFast,
  planRoute,
  submitTripFeedback,
} from './api/client';
import { ChargingStation, RoutePlanResponse } from './types/route';
import MapView from './components/MapView';
import ComparisonChart from './components/ComparisonChart';
import DemoSelector from './components/DemoSelector';
import Sidebar, { NavPage } from './components/Sidebar';
import Header from './components/Header';
import RouteCards from './components/RouteCards';
import BatteryPanel from './components/BatteryPanel';
import AnalyticsView from './components/AnalyticsView';

type PlannerTab = 'summary' | 'directions' | 'chargers';

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('planner');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return (localStorage.getItem('routevedas_theme') as 'dark' | 'light') || 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light-theme', theme === 'light');
    localStorage.setItem('routevedas_theme', theme);
  }, [theme]);
  const [apiOnline, setApiOnline] = useState(false);
  const [tomtomKey, setTomtomKey] = useState('');
  const [standaloneStations, setStandaloneStations] = useState<ChargingStation[]>([]);

  useEffect(() => {
    checkHealth().then((h) => setApiOnline(h.ok));
    fetchConfig().then((cfg) => setTomtomKey(cfg.tomtom_tile_key));
    fetchNearbyStations(18.798, 73.367, 45).then(setStandaloneStations);
  }, []);

  const [origin, setOrigin] = useState('Pune');
  const [destination, setDestination] = useState('Mumbai');
  const [batteryPct, setBatteryPct] = useState(80);
  const [capacity, setCapacity] = useState(60);
  const [efficiency, setEfficiency] = useState(6);
  const [reservePct, setReservePct] = useState(15);
  const [trafficMode, setTrafficMode] = useState<'live' | 'simulated'>('live');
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

  // Google Maps-style collapsible planner sidebar & tabs
  const [plannerOpen, setPlannerOpen] = useState(true);
  const [showEvSettings, setShowEvSettings] = useState(false);
  const [plannerTab, setPlannerTab] = useState<PlannerTab>('summary');
  const [actualKwh, setActualKwh] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);

  const originTimerRef = useRef<number | null>(null);
  const destTimerRef = useRef<number | null>(null);
  const originAbortRef = useRef<AbortController | null>(null);
  const destAbortRef = useRef<AbortController | null>(null);
  const searchBoxRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setOriginSug([]);
        setDestSug([]);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const cancelOriginSug = () => {
    if (originTimerRef.current) window.clearTimeout(originTimerRef.current);
    if (originAbortRef.current) originAbortRef.current.abort();
  };

  const cancelDestSug = () => {
    if (destTimerRef.current) window.clearTimeout(destTimerRef.current);
    if (destAbortRef.current) destAbortRef.current.abort();
  };

  const handleOriginSuggestions = (q: string) => {
    cancelDestSug();
    setDestSug([]);
    cancelOriginSug();
    if (q.trim().length < 2) {
      setOriginSug([]);
      return;
    }
    originTimerRef.current = window.setTimeout(() => {
      const ctrl = new AbortController();
      originAbortRef.current = ctrl;
      fetchSuggestionsFast(q, setOriginSug, ctrl.signal);
    }, 120);
  };

  const handleDestSuggestions = (q: string) => {
    cancelOriginSug();
    setOriginSug([]);
    cancelDestSug();
    if (q.trim().length < 2) {
      setDestSug([]);
      return;
    }
    destTimerRef.current = window.setTimeout(() => {
      const ctrl = new AbortController();
      destAbortRef.current = ctrl;
      fetchSuggestionsFast(q, setDestSug, ctrl.signal);
    }, 120);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
        setOrigin(coords);
        setOriginSug([]);
        fetchNearbyStations(pos.coords.latitude, pos.coords.longitude, 25).then(setStandaloneStations);
      },
      () => setError('Unable to access GPS location. Please allow location permission.')
    );
  };

  const runPlan = async (
    sc = scenario,
    pct = batteryPct,
    excl = excludedIds,
    customOrigin?: string,
    customDest?: string
  ) => {
    const src = (customOrigin ?? origin).trim();
    const dst = (customDest ?? destination).trim();
    if (loading) return;
    if (!src || !dst) {
      setError('Please enter both origin and destination.');
      setPlan(null);
      return;
    }
    if (src.toLowerCase() === dst.toLowerCase()) {
      setError('Origin and destination cannot be the same.');
      setPlan(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await planRoute({
        origin: src,
        destination: dst,
        battery_pct: pct,
        battery_capacity_kwh: capacity,
        efficiency_km_per_kwh: efficiency,
        min_reserve_pct: reservePct,
        temperature_c: 28,
        traffic_mode: trafficMode,
        traffic_level: trafficLevel,
        ac_on: acOn,
        excluded_station_ids: excl,
        demo_scenario: sc,
      });
      setPlan(data);
      setSelectedRouteId(data.recommended_route_id);
      setFeedbackMsg('');
      setActualKwh('');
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
    setOriginSug([]);
    setDestSug([]);
    await runPlan();
  };

  const activeRoute =
    plan?.routes.find((r) => r.id === selectedRouteId) ||
    plan?.routes.find((r) => r.is_recommended) ||
    null;

  const PAGE_META: Record<NavPage, { title: string; desc: string }> = {
    overview: { title: 'Platform Overview', desc: 'Intelligent journeys. Smarter energy. Better routes.' },
    planner: {
      title: 'Journey Planner',
      desc: 'Google Maps-style search, live traffic, turn-by-turn directions & EV charging stations.',
    },
    stations: { title: 'Charging Stations', desc: 'OpenChargeMap locations where available, plus curated corridor stations, with ML-predicted queue wait (simulated telemetry).' },
    analytics: { title: 'AI & ML Analytics', desc: 'Scikit-learn RandomForest evaluation metrics vs. baseline.' },
    about: { title: 'About RouteVedas', desc: 'Architecture, live traffic data sources, and transparency.' },
  };

  return (
    <div className="app-shell min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          title={PAGE_META[activePage].title}
          description={PAGE_META[activePage].desc}
          apiOnline={apiOnline}
          demoScenario={scenario}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        />

        <main className="flex-1 p-4 md:p-5 space-y-5 max-w-[1600px] w-full mx-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm">
              {error}
            </div>
          )}

          {activePage === 'overview' && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-3 gap-4">
                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-xs text-slate-400">Backend API Status</div>
                  <div className="text-lg font-semibold text-white mt-1">
                    {apiOnline ? 'Connected' : 'Offline (server may be waking up, retry in ~30 s)'}
                  </div>
                </div>
                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-xs text-slate-400">EV Chargers Visible</div>
                  <div className="text-lg font-semibold text-emerald-400 mt-1">
                    {activeRoute
                      ? activeRoute.nearby_stations?.length ?? activeRoute.charging_stops.length
                      : standaloneStations.length}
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
                className="px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 transition"
              >
                Open Journey Planner
              </button>
            </div>
          )}

          {activePage === 'analytics' && <AnalyticsView />}

          {activePage === 'about' && (
            <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-sm text-slate-300">
              <h2 className="text-base font-semibold text-white">RouteVedas — Data Transparency</h2>
              <p>
                <strong>Real APIs:</strong> TomTom Live Traffic & Routing (when TOMTOM_API_KEY is set), OpenRouteService /
                OSRM (turn-by-turn roads & elevation), OpenChargeMap (EV station locations & kW), Open-Meteo (live
                temperature).
              </p>
              <p>
                <strong>Machine Learning:</strong> Two Scikit-learn RandomForestRegressor models trained on reproducible
                synthetic datasets, evaluated with MAE, RMSE, and R².
              </p>
            </div>
          )}

          {activePage === 'stations' && (
            <div className="space-y-4">
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(activeRoute?.nearby_stations?.length
                  ? activeRoute.nearby_stations
                  : standaloneStations
                ).map((s) => (
                  <div key={s.id} className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="font-semibold text-white text-sm">{s.name}</div>
                        <div className="text-xs text-slate-400">
                          Lat {s.lat.toFixed(4)}, Lon {s.lon.toFixed(4)}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        {s.power_kw} kW
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="p-2 rounded bg-slate-950 border border-slate-800">
                        <div className="text-slate-400">Ports</div>
                        <div className="font-semibold text-white">
                          {s.available_ports}/{s.total_ports}
                        </div>
                      </div>
                      <div className="p-2 rounded bg-slate-950 border border-slate-800">
                        <div className="text-slate-400">Queue</div>
                        <div className="font-semibold text-white">{s.queue_length}</div>
                      </div>
                      <div className="p-2 rounded bg-slate-950 border border-slate-800">
                        <div className="text-slate-400">ML Wait</div>
                        <div className="font-semibold text-amber-300">{s.predicted_wait_min} min</div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                      <span>{s.is_simulated ? 'Curated / Simulated' : 'OpenChargeMap Live'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const coordDest = `${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`;
                          setDestination(coordDest);
                          setActivePage('planner');
                          runPlan(scenario, batteryPct, excludedIds, origin, coordDest);
                        }}
                        className="text-emerald-400 hover:text-emerald-300 font-semibold"
                      >
                        Navigate →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activePage === 'planner' && (
            <div className="space-y-4">
              {/* Top Quick Bar: Live Traffic Badge + Demo Presets */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-medium">
                    <Activity className="w-3.5 h-3.5" />
                    {trafficMode === 'live'
                      ? plan?.traffic_source || 'Real-Time Live Traffic Active'
                      : `Simulated Traffic (${trafficLevel})`}
                  </span>
                  {plan?.live_temperature_c !== undefined && (
                    <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300">
                      🌡️ {plan.live_temperature_c}°C
                    </span>
                  )}
                </div>
                <DemoSelector
                  activeScenario={scenario}
                  onSelect={(sc, pct) => {
                    setScenario(sc);
                    setBatteryPct(pct);
                    if (sc === 'heavy_traffic') {
                      setTrafficMode('simulated');
                      setTrafficLevel('high');
                    } else {
                      setTrafficMode('live');
                    }
                    if (origin && destination) runPlan(sc, pct);
                  }}
                />
              </div>

              {/* Google Maps-style Split View: Collapsible Planner Sidebar + Interactive Map */}
              <div className="relative flex flex-col lg:flex-row gap-4 items-stretch">
                {/* Collapsible Route & Directions Sidebar */}
                {plannerOpen ? (
                  <div className="w-full lg:w-[390px] shrink-0 rounded-2xl bg-slate-900/95 border border-slate-800 shadow-2xl flex flex-col max-h-[680px]">
                    <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Navigation className="w-4 h-4 text-emerald-400" />
                        <span className="font-bold text-sm text-white">Route & Directions</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPlannerOpen(false)}
                        className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                        title="Collapse Planner Sidebar"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 overflow-y-auto space-y-3.5 flex-1">
                      <form ref={searchBoxRef} onSubmit={handleSubmit} className="space-y-2.5">
                        {/* Origin Search */}
                        <div className="relative flex gap-1.5">
                          <div className="relative flex-1">
                            <MapPin className="w-3.5 h-3.5 text-emerald-400 absolute left-3 top-3" />
                            <input
                              value={origin}
                              onFocus={() => setDestSug([])}
                              onChange={(e) => {
                                setOrigin(e.target.value);
                                handleOriginSuggestions(e.target.value);
                              }}
                              placeholder="Search any starting location..."
                              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 focus:border-emerald-500 outline-none text-sm"
                              required
                            />
                            {originSug.length > 0 && (
                              <div className="absolute left-0 right-0 mt-1 bg-slate-950 border border-slate-700 rounded-xl shadow-2xl z-50 max-h-44 overflow-y-auto">
                                {originSug.map((s, i) => (
                                  <button
                                    key={i}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      cancelOriginSug();
                                      setOrigin(s.name);
                                      setOriginSug([]);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs hover:bg-slate-800 border-b border-slate-800/60 last:border-0"
                                  >
                                    📍 {s.name}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={handleUseMyLocation}
                            title="Use Current GPS Location"
                            className="px-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-slate-300 hover:text-emerald-400 hover:border-emerald-500/50 transition"
                          >
                            <Crosshair className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Swap & Destination Search */}
                        <div className="relative flex gap-1.5">
                          <div className="relative flex-1">
                            <MapPin className="w-3.5 h-3.5 text-rose-400 absolute left-3 top-3" />
                            <input
                              value={destination}
                              onFocus={() => setOriginSug([])}
                              onChange={(e) => {
                                setDestination(e.target.value);
                                handleDestSuggestions(e.target.value);
                              }}
                              placeholder="Search any destination..."
                              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 focus:border-emerald-500 outline-none text-sm"
                              required
                            />
                            {destSug.length > 0 && (
                              <div className="absolute left-0 right-0 mt-1 bg-slate-950 border border-slate-700 rounded-xl shadow-2xl z-50 max-h-44 overflow-y-auto">
                                {destSug.map((s, i) => (
                                  <button
                                    key={i}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      cancelDestSug();
                                      setDestination(s.name);
                                      setDestSug([]);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs hover:bg-slate-800 border-b border-slate-800/60 last:border-0"
                                  >
                                    📍 {s.name}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const tmp = origin;
                              setOrigin(destination);
                              setDestination(tmp);
                            }}
                            title="Swap Origin & Destination"
                            className="px-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-slate-300 hover:text-emerald-400 hover:border-emerald-500/50 transition"
                          >
                            <ArrowUpDown className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Collapsible EV & Traffic Settings */}
                        <button
                          type="button"
                          onClick={() => setShowEvSettings((v) => !v)}
                          className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 hover:border-slate-700 transition"
                        >
                          <span className="flex items-center gap-2">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                            EV: <strong>{batteryPct}%</strong> · {capacity} kWh ·{' '}
                            {trafficMode === 'live' ? 'Live Traffic' : `Sim (${trafficLevel})`}
                          </span>
                          {showEvSettings ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>

                        {showEvSettings && (
                          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 text-xs">
                            <div className="grid grid-cols-2 gap-2">
                              <label>
                                Battery %
                                <input
                                  type="number"
                                  value={batteryPct}
                                  onChange={(e) => setBatteryPct(+e.target.value)}
                                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
                                />
                              </label>
                              <label>
                                Capacity (kWh)
                                <input
                                  type="number"
                                  value={capacity}
                                  onChange={(e) => setCapacity(+e.target.value)}
                                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
                                />
                              </label>
                              <label>
                                Efficiency (km/kWh)
                                <input
                                  type="number"
                                  value={efficiency}
                                  onChange={(e) => setEfficiency(+e.target.value)}
                                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
                                />
                              </label>
                              <label>
                                Min Reserve %
                                <input
                                  type="number"
                                  value={reservePct}
                                  onChange={(e) => setReservePct(+e.target.value)}
                                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
                                />
                              </label>
                            </div>

                            <label className="block">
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
                                className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs"
                              >
                                <option value="demo">Hackathon Demo EV (60 kWh, 6 km/kWh)</option>
                                <option value="nexon">Tata Nexon EV LR (45 kWh, 6.8 km/kWh)</option>
                                <option value="zs">MG ZS EV (50.3 kWh, 6.5 km/kWh)</option>
                                <option value="ioniq">Hyundai Ioniq 5 (72.6 kWh, 6.2 km/kWh)</option>
                              </select>
                            </label>

                            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={acOn}
                                onChange={(e) => setAcOn(e.target.checked)}
                                className="accent-emerald-500"
                              />
                              Cabin AC / Climate Load (+8% energy)
                            </label>

                            <div className="grid grid-cols-2 gap-2">
                              <label>
                                Traffic Mode
                                <select
                                  value={trafficMode}
                                  onChange={(e) => setTrafficMode(e.target.value as 'live' | 'simulated')}
                                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
                                >
                                  <option value="live">Real-Time Live</option>
                                  <option value="simulated">Simulated Demo</option>
                                </select>
                              </label>
                              {trafficMode === 'simulated' && (
                                <label>
                                  Sim Level
                                  <select
                                    value={trafficLevel}
                                    onChange={(e) => setTrafficLevel(e.target.value)}
                                    className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
                                  >
                                    <option value="low">Low</option>
                                    <option value="medium">Medium</option>
                                    <option value="high">High</option>
                                  </select>
                                </label>
                              )}
                            </div>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-bold text-sm shadow-lg transition disabled:opacity-60"
                        >
                          {loading ? 'Finding Live Route...' : 'Get Directions & EV Route'}
                        </button>
                      </form>

                      {/* Sidebar Tabs for Results: Summary | Directions | Chargers */}
                      {plan && activeRoute && (
                        <div className="space-y-3 pt-2 border-t border-slate-800">
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                            {(
                              [
                                { id: 'summary', label: 'Summary' },
                                { id: 'directions', label: `Steps (${activeRoute.directions?.length || 0})` },
                                {
                                  id: 'chargers',
                                  label: `Chargers (${activeRoute.nearby_stations?.length || activeRoute.charging_stops.length})`,
                                },
                              ] as { id: PlannerTab; label: string }[]
                            ).map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setPlannerTab(t.id)}
                                className={`py-1.5 rounded-lg font-semibold transition ${
                                  plannerTab === t.id
                                    ? 'bg-emerald-500 text-slate-950'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>

                          {plannerTab === 'summary' && (
                            <div className="space-y-2.5 text-xs">
                              {/* Open in Google Maps + EV vs Petrol Savings */}
                              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                                    <Leaf className="w-3.5 h-3.5" />
                                    EV vs Petrol Savings
                                  </span>
                                  <a
                                    href={`https://www.google.com/maps/dir/?api=1&origin=${plan.origin.lat},${plan.origin.lon}&destination=${plan.destination.lat},${plan.destination.lon}&travelmode=driving`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 text-slate-950 font-bold text-[11px] hover:bg-sky-400 transition"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    Open in Google Maps
                                  </a>
                                </div>
                                <div className="grid grid-cols-3 gap-1.5 text-center">
                                  <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-800">
                                    <div className="text-[10px] text-slate-400">EV Cost</div>
                                    <div className="font-bold text-white">₹{Math.round(activeRoute.predicted_energy_kwh * 12)}</div>
                                  </div>
                                  <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-800">
                                    <div className="text-[10px] text-slate-400">Money Saved</div>
                                    <div className="font-bold text-emerald-400">
                                      ₹{Math.max(0, Math.round((activeRoute.distance_km / 15) * 105 - activeRoute.predicted_energy_kwh * 12))}
                                    </div>
                                  </div>
                                  <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-800">
                                    <div className="text-[10px] text-slate-400">CO₂ Saved</div>
                                    <div className="font-bold text-teal-400">{(activeRoute.distance_km * 0.16).toFixed(1)} kg</div>
                                  </div>
                                </div>
                              </div>

                              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                                <div className="font-bold text-emerald-400">AI Route Insights</div>
                                {plan.explanation.map((line, i) => (
                                  <div key={i} className="text-slate-300">
                                    • {line}
                                  </div>
                                ))}
                              </div>

                              {/* ML Trip Feedback Logger */}
                              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                                <div className="font-semibold text-slate-200">Log Actual Trip Energy (ML Feedback)</div>
                                <div className="flex gap-1.5">
                                  <input
                                    type="number"
                                    step="0.1"
                                    value={actualKwh}
                                    onChange={(e) => setActualKwh(e.target.value)}
                                    placeholder={`Predicted: ${activeRoute.predicted_energy_kwh} kWh`}
                                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={submittingFb || !actualKwh}
                                    onClick={async () => {
                                      setSubmittingFb(true);
                                      try {
                                        const avgSpd = activeRoute.distance_km / Math.max(activeRoute.drive_time_min / 60, 0.1);
                                        const res = await submitTripFeedback({
                                          distance_km: activeRoute.distance_km,
                                          avg_speed_kmh: Number(avgSpd.toFixed(1)),
                                          traffic_density: activeRoute.traffic_density,
                                          elevation_gain_m: activeRoute.elevation_gain_m,
                                          temperature_c: plan.live_temperature_c ?? 28,
                                          predicted_kwh: activeRoute.predicted_energy_kwh,
                                          actual_kwh: parseFloat(actualKwh),
                                        });
                                        setFeedbackMsg(`Logged! Total ML feedback trips: ${res.total_feedback_logs}`);
                                      } catch {
                                        setFeedbackMsg('Failed to log feedback');
                                      } finally {
                                        setSubmittingFb(false);
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400 disabled:opacity-50"
                                  >
                                    {submittingFb ? '...' : 'Save'}
                                  </button>
                                </div>
                                {feedbackMsg && (
                                  <div className="flex items-center gap-1 text-[11px] text-emerald-400">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>{feedbackMsg}</span>
                                  </div>
                                )}
                              </div>

                              {activeRoute.charging_stops.length > 0 && (
                                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 space-y-1.5">
                                  <div className="flex justify-between items-center">
                                    <span className="font-semibold">
                                      ⚡ Required Stops ({activeRoute.charging_stops.length})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextExcl = [...excludedIds, activeRoute.charging_stops[0].id];
                                        setExcludedIds(nextExcl);
                                        runPlan(scenario, batteryPct, nextExcl);
                                      }}
                                      className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] hover:bg-rose-500/30"
                                    >
                                      Avoid First & Replan
                                    </button>
                                  </div>
                                  {activeRoute.charging_stops.map((st, idx) => (
                                    <div key={st.id} className="text-[11px] text-amber-100/90">
                                      {idx + 1}. <strong>{st.name}</strong> (@ {st.route_km ?? '—'} km) ·{' '}
                                      {st.arrival_pct ?? '—'}% → {st.departure_pct ?? '—'}%
                                    </div>
                                  ))}
                                </div>
                              )}

                              {activeRoute.districts_passed && activeRoute.districts_passed.length > 0 && (
                                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300">
                                  🛣️ <strong>Corridor:</strong> {activeRoute.districts_passed.join(' → ')}
                                </div>
                              )}
                            </div>
                          )}

                          {plannerTab === 'directions' && (
                            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                              {(activeRoute.directions || []).length === 0 ? (
                                <div className="text-xs text-slate-400 p-2">
                                  Turn-by-turn steps unavailable for this fallback route.
                                </div>
                              ) : (
                                (activeRoute.directions || []).map((step, i) => (
                                  <div
                                    key={i}
                                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 flex items-start justify-between gap-2 text-xs"
                                  >
                                    <div className="flex gap-2">
                                      <span className="w-5 h-5 rounded-full bg-slate-800 text-emerald-400 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                                        {i + 1}
                                      </span>
                                      <span className="text-slate-200">{step.instruction}</span>
                                    </div>
                                    <span className="text-[11px] text-slate-400 shrink-0">
                                      {step.distance_km} km
                                    </span>
                                  </div>
                                ))
                              )}
                            </div>
                          )}

                          {plannerTab === 'chargers' && (
                            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                              {(activeRoute.nearby_stations || activeRoute.charging_stops).map((st) => (
                                <div
                                  key={st.id}
                                  className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-white truncate flex items-center gap-1">
                                      <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                      {st.name}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold shrink-0">
                                      {st.power_kw} kW
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                                    <span>
                                      Ports: {st.available_ports}/{st.total_ports} · Wait: {st.predicted_wait_min}m
                                    </span>
                                    <span>@ {st.route_km ?? '—'} km</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPlannerOpen(true)}
                    className="self-start flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white hover:border-emerald-500 transition shadow-lg"
                  >
                    <ChevronRight className="w-4 h-4 text-emerald-400" />
                    <span>Open Planner</span>
                  </button>
                )}

                {/* Main Map Canvas */}
                <div className="flex-1 min-w-0">
                  <MapView
                    plan={plan}
                    selectedRouteId={selectedRouteId}
                    onSelectRoute={setSelectedRouteId}
                    tomtomTileKey={tomtomKey}
                    standaloneStations={standaloneStations}
                    heightClass="h-[580px] lg:h-[680px]"
                    onUseStationAsDest={(stn) => {
                      const coordDest = `${stn.lat.toFixed(5)}, ${stn.lon.toFixed(5)}`;
                      setDestination(coordDest);
                      runPlan(scenario, batteryPct, excludedIds, origin, coordDest);
                    }}
                    onExcludeStation={(id) => {
                      const nextExcl = [...excludedIds, id];
                      setExcludedIds(nextExcl);
                      runPlan(scenario, batteryPct, nextExcl);
                    }}
                  />
                </div>
              </div>

              {/* Below Map: Route Comparison Cards, Battery SOC & Analytics Chart */}
              {plan && (
                <div className="space-y-5">
                  <RouteCards
                    routes={plan.routes}
                    selectedRouteId={selectedRouteId}
                    onSelect={setSelectedRouteId}
                  />
                  {activeRoute && (
                    <BatteryPanel
                      route={activeRoute}
                      batteryPct={batteryPct}
                      capacityKwh={capacity}
                      reservePct={reservePct}
                    />
                  )}
                  <ComparisonChart routes={plan.routes} />
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
