import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CloudSun,
  Crosshair,
  Database,
  ExternalLink,
  Gauge,
  Leaf,
  MapPin,
  Mountain,
  Navigation,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Zap,
  CheckCircle2,
} from 'lucide-react';
import {
  checkHealth,
  fetchConfig,
  fetchNearbyStations,
  fetchSuggestionsFast,
  planRoute,
  submitTripFeedback,
  authMe,
  AuthUser,
  fetchJourneys,
  saveJourneyApi,
  deleteJourneyApi,
  JourneyRecord,
  setStoredToken,
  reverseGeocode,
  API_BASE,
} from './api/client';
import { ChargingStation, RoutePlanResponse } from './types/route';
import MapView from './components/MapView';
import ComparisonChart from './components/ComparisonChart';
import DemoSelector from './components/DemoSelector';
import Sidebar, { NavPage } from './components/Sidebar';
import Header from './components/Header';
import { RouteCardEnhanced } from './components/RouteCardEnhanced';
import BatteryPanel from './components/BatteryPanel';
import AnalyticsView from './components/AnalyticsView';
import AuthModal from './components/AuthModal';
import HistoryView from './components/HistoryView';
import LiveTrackerBar from './components/LiveTrackerBar';
import NaiveVsRouteVedas from './components/NaiveVsRouteVedas';
import MultiStopPlanner from './components/MultiStopPlanner';
import OcppAndTelemetryPanel, { InjectedTelemetry } from './components/OcppAndTelemetryPanel';
import { ReserveSOCSlider } from './components/ReserveSOCSlider';
import { CompetitorComparison } from './components/CompetitorComparison';

const EV_TARIFF_INR_PER_KWH = 12;
const PETROL_EFFICIENCY_KM_PER_L = 15;
const PETROL_PRICE_INR_PER_L = 105;

const VEHICLE_PRESETS: Array<{ name: string; capacityKwh: number; kmPerKwh: number }> = [
  { name: 'Tata Curvv EV - 585 km range', capacityKwh: 55.0, kmPerKwh: 8.2 },
  { name: 'Tata Nexon EV MAX - 437 km range', capacityKwh: 40.5, kmPerKwh: 7.8 },
  { name: 'MG ZS EV - 461 km range', capacityKwh: 50.3, kmPerKwh: 7.2 },
  { name: 'MG Comet EV - 230 km range', capacityKwh: 17.3, kmPerKwh: 9.8 },
  { name: 'Hyundai Ioniq 5 - 631 km range', capacityKwh: 72.6, kmPerKwh: 6.9 },
  { name: 'Hyundai Kona Electric - 452 km range', capacityKwh: 39.2, kmPerKwh: 8.4 },
  { name: 'Mahindra XUV400 - 456 km range', capacityKwh: 39.4, kmPerKwh: 8.1 },
  { name: 'BYD Atto 3 - 521 km range', capacityKwh: 60.5, kmPerKwh: 7.1 },
  { name: 'Kia EV6 - 708 km range', capacityKwh: 77.4, kmPerKwh: 7.0 },
  { name: 'Tata Tigor EV - 315 km range', capacityKwh: 26.0, kmPerKwh: 8.6 },
];

type PlannerTab = 'summary' | 'directions' | 'chargers';

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('planner');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalInitialTab, setAuthModalInitialTab] = useState<'login' | 'signup'>('login');
  const [journeys, setJourneys] = useState<JourneyRecord[]>([]);
  const [historyToast, setHistoryToast] = useState('');
  const [reservationToast, setReservationToast] = useState('');
  const [showDevSimulators, setShowDevSimulators] = useState(false);
  const [planBatteryPct, setPlanBatteryPct] = useState(80);
  const planReqIdRef = useRef(0);
  const [injectedTelemetry, setInjectedTelemetry] = useState<InjectedTelemetry | null>(null);
  const [ocppLocalOverrides, setOcppLocalOverrides] = useState<Record<string, { available_ports: number; queue_length: number }>>({});

  const loadUserJourneys = useCallback(async () => {
    try {
      const list = await fetchJourneys();
      setJourneys(list);
    } catch {
      setJourneys([]);
    }
  }, []);

  useEffect(() => {
    authMe().then((u) => {
      if (u) {
        setUser(u);
        loadUserJourneys();
      }
    });
  }, [loadUserJourneys]);

  const handleAuthenticated = (u: AuthUser) => {
    setUser(u);
    loadUserJourneys();
    setHistoryToast(`Signed in as ${u.name}`);
    window.setTimeout(() => setHistoryToast(''), 3000);
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setJourneys([]);
    setHistoryToast('Signed out');
    window.setTimeout(() => setHistoryToast(''), 2500);
  };

  const handleSaveJourney = async (payload: Omit<JourneyRecord, 'id' | 'created_at' | 'user_id'>) => {
    if (!user) {
      setAuthModalInitialTab('login');
      setAuthModalOpen(true);
      setHistoryToast('Sign in or use Demo Mode to save journeys!');
      window.setTimeout(() => setHistoryToast(''), 3200);
      return;
    }
    try {
      await saveJourneyApi(payload);
      await loadUserJourneys();
      setHistoryToast('Saved to Journey History!');
      window.setTimeout(() => setHistoryToast(''), 3000);
    } catch {
      setHistoryToast('Could not save journey — check backend connection.');
      window.setTimeout(() => setHistoryToast(''), 3200);
    }
  };

  const handleDeleteJourney = async (id: number) => {
    try {
      await deleteJourneyApi(id);
      setJourneys((prev) => prev.filter((j) => j.id !== id));
    } catch {
      // ignore
    }
  };
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return (localStorage.getItem('routevedas_theme') as 'dark' | 'light') || 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light-theme', theme === 'light');
    localStorage.setItem('routevedas_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback((originX: number, originY: number) => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    const farthestX = Math.max(originX, window.innerWidth - originX);
    const farthestY = Math.max(originY, window.innerHeight - originY);
    const radius = Math.hypot(farthestX, farthestY);
    document.documentElement.style.setProperty('--theme-origin-x', `${originX}px`);
    document.documentElement.style.setProperty('--theme-origin-y', `${originY}px`);
    document.documentElement.style.setProperty('--theme-radius', `${radius}px`);

    const applyTheme = () => {
      flushSync(() => setTheme(nextTheme));
    };

    if (document.startViewTransition) {
      document.startViewTransition(applyTheme);
    } else {
      applyTheme();
    }
  }, [theme]);

  const [apiOnline, setApiOnline] = useState(false);
  const [apiLatencyMs, setApiLatencyMs] = useState<number | null>(null);
  const [liveTrafficEnabled, setLiveTrafficEnabled] = useState(false);
  const [tomtomKey, setTomtomKey] = useState('');
  const [standaloneStations, setStandaloneStations] = useState<ChargingStation[]>([]);

  const refreshConnection = useCallback(() => {
    const t0 = performance.now();
    checkHealth().then((h) => {
      setApiOnline(h.ok);
      setLiveTrafficEnabled(Boolean(h.live_traffic_enabled));
      setApiLatencyMs(h.ok ? Math.round(performance.now() - t0) : null);
      if (h.ok) {
        fetchConfig().then((cfg) => setTomtomKey(cfg.tomtom_tile_key));
        fetchNearbyStations(18.798, 73.367, 60).then((st) => {
          if (st.length > 0) setStandaloneStations(st);
        });
      }
    });
  }, []);

  useEffect(() => {
    refreshConnection();
  }, [refreshConnection]);

  const autoDarkRef = useRef(false);
  useEffect(() => {
    if (apiOnline && !autoDarkRef.current) {
      autoDarkRef.current = true;
      setTheme('dark');
    }
  }, [apiOnline]);

  useEffect(() => {
    if (apiOnline) return;
    const id = window.setInterval(refreshConnection, 5000);
    return () => window.clearInterval(id);
  }, [apiOnline, refreshConnection]);

  const [origin, setOrigin] = useState('Pune');
  const [destination, setDestination] = useState('Mumbai');
  const [batteryPct, setBatteryPct] = useState(80);
  const [capacity, setCapacity] = useState(60);
  const [efficiency, setEfficiency] = useState(6);
  const [reservePct, setReservePct] = useState(15);
  const [selectedVehicle, setSelectedVehicle] = useState('Custom');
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

  const [plannerOpen, setPlannerOpen] = useState(true);
  const [showEvSettings, setShowEvSettings] = useState(false);
  const [plannerTab, setPlannerTab] = useState<PlannerTab>('summary');
  const [actualKwh, setActualKwh] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);

  // Charging Stations filter & sort state
  const [stationQuery, setStationQuery] = useState('');
  const [stationFilter, setStationFilter] = useState<'all' | 'available' | 'fast'>('all');
  const [stationSort, setStationSort] = useState<'wait' | 'power' | 'name'>('wait');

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
    setError('');
    setOrigin('Finding your address...');
    setOriginSug([]);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        fetchNearbyStations(latitude, longitude, 25).then(setStandaloneStations);
        const addressName = await reverseGeocode(latitude, longitude);
        setOrigin(addressName);
        setOriginSug([]);
      },
      () => {
        setOrigin('');
        setError('Unable to access GPS location. Please allow location permission.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const runPlan = async (
    sc = scenario,
    pct = batteryPct,
    excl = excludedIds,
    customOrigin?: string,
    customDest?: string,
    overrides?: { acOn?: boolean; trafficMode?: 'live' | 'simulated'; trafficLevel?: 'low' | 'medium' | 'high' }
  ) => {
    const src = (customOrigin ?? origin).trim();
    const dst = (customDest ?? destination).trim();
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
    if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
      setError('Battery % must be between 1 and 100.');
      return;
    }
    if (!Number.isFinite(capacity) || capacity <= 5 || capacity > 200) {
      setError('Battery capacity must be between 6 and 200 kWh.');
      return;
    }
    if (!Number.isFinite(efficiency) || efficiency <= 1 || efficiency > 15) {
      setError('Efficiency must be between 1.1 and 15 km/kWh.');
      return;
    }
    if (!Number.isFinite(reservePct) || reservePct < 5 || reservePct > 50) {
      setError('Minimum reserve % must be between 5 and 50.');
      return;
    }
    const effTrafficMode = overrides?.trafficMode ?? trafficMode;
    const effTrafficLevel = overrides?.trafficLevel ?? trafficLevel;
    const effAcOn = overrides?.acOn ?? acOn;

    const reqId = ++planReqIdRef.current;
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
        reserve_soc: reservePct,
        temperature_c: injectedTelemetry ? injectedTelemetry.battery_temp_c : 28,
        traffic_mode: effTrafficMode,
        traffic_level: effTrafficLevel,
        ac_on: effAcOn,
        excluded_station_ids: excl,
        demo_scenario: sc,
      });
      if (reqId !== planReqIdRef.current) return; // Ignore stale response
      setPlan(data);
      setPlanBatteryPct(pct);
      setSelectedRouteId(data.recommended_route_id);
      setFeedbackMsg('');
      setActualKwh('');

      // Auto-save planned route to Journey History when user is signed in
      if (user) {
        const best =
          data.routes.find((r) => r.id === data.recommended_route_id) ||
          data.routes[0];
        if (best) {
          const tripTitle = `${src} → ${dst}`;
          const isDup =
            journeys.length > 0 &&
            journeys[0].mode === 'planned' &&
            journeys[0].title === tripTitle &&
            Math.abs(journeys[0].distance_km - best.distance_km) < 0.2;
          if (!isDup) {
            const evCost = best.predicted_energy_kwh * EV_TARIFF_INR_PER_KWH;
            const petrolCost = (best.distance_km / PETROL_EFFICIENCY_KM_PER_L) * PETROL_PRICE_INR_PER_L;
            saveJourneyApi({
              title: tripTitle,
              origin: src,
              destination: dst,
              mode: 'planned',
              distance_km: Number(best.distance_km.toFixed(1)),
              duration_min: Number(best.total_time_min.toFixed(1)),
              avg_speed_kmh: Number((best.distance_km / Math.max(best.drive_time_min / 60, 0.05)).toFixed(1)),
              energy_kwh: Number(best.predicted_energy_kwh.toFixed(2)),
              fuel_saved_inr: Math.round(Math.max(0, petrolCost - evCost)),
              co2_saved_kg: Number((best.distance_km * 0.16).toFixed(1)),
              notes: `EV ${pct}% · ${capacity} kWh · ${best.charging_stops.length} charging stop(s) · ${best.is_feasible ? 'Feasible' : 'Check range'}`,
              geometry: best.geometry.map(([lon, lat]) => [lat, lon] as [number, number]),
            })
              .then(() => {
                loadUserJourneys();
                setHistoryToast(`Saved "${tripTitle}" to Journey History!`);
                window.setTimeout(() => setHistoryToast(''), 3000);
              })
              .catch(() => {});
          }
        }
      }
    } catch (err: unknown) {
      setPlan(null);
      setSelectedRouteId(null);
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!plan || !origin.trim() || !destination.trim()) return;
    const timer = window.setTimeout(() => {
      runPlan(scenario, batteryPct, excludedIds);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [reservePct]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOriginSug([]);
    setDestSug([]);
    await runPlan();
  };

  const activeRoute =
    plan?.routes.find((r) => r.id === selectedRouteId) ||
    plan?.routes.find((r) => r.is_recommended) ||
    plan?.routes[0] ||
    null;

  const allVisibleStations = activeRoute?.nearby_stations?.length
    ? activeRoute.nearby_stations
    : standaloneStations;

  const filteredStations = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    return allVisibleStations
      .filter((s) => {
        if (q && !s.name.toLowerCase().includes(q)) return false;
        if (stationFilter === 'available' && s.available_ports === 0) return false;
        if (stationFilter === 'fast' && s.power_kw < 100) return false;
        return true;
      })
      .sort((a, b) => {
        if (stationSort === 'power') return b.power_kw - a.power_kw;
        if (stationSort === 'name') return a.name.localeCompare(b.name);
        return a.predicted_wait_min - b.predicted_wait_min;
      });
  }, [allVisibleStations, stationQuery, stationFilter, stationSort]);

  const networkStats = useMemo(() => {
    const list = allVisibleStations;
    if (list.length === 0) return { count: 0, avgWait: 0, freePorts: 0, maxKw: 0 };
    const avgWait = list.reduce((acc, s) => acc + s.predicted_wait_min, 0) / list.length;
    const freePorts = list.reduce((acc, s) => acc + s.available_ports, 0);
    const maxKw = Math.max(...list.map((s) => s.power_kw));
    return { count: list.length, avgWait: Number(avgWait.toFixed(1)), freePorts, maxKw };
  }, [allVisibleStations]);

  const launchScenarioFromOverview = (sc: string, pct: number) => {
    setScenario(sc);
    setBatteryPct(pct);
    if (sc === 'heavy_traffic') {
      setTrafficMode('simulated');
      setTrafficLevel('high');
    } else {
      setTrafficMode('live');
    }
    setActivePage('planner');
    runPlan(sc, pct);
  };

  const PAGE_META: Record<NavPage, { title: string; desc: string }> = {
    overview: { title: 'Platform Overview', desc: 'Intelligent journeys. Smarter energy. Better routes.' },
    planner: {
      title: 'Journey Planner',
      desc: 'EV-aware routing with live congestion, battery reserve feasibility & ML-predicted charging stops.',
    },
    history: { title: 'Journey History', desc: 'Saved EV trips, live GPS tracks & simulated demos synced to SQLite.' },
    stations: {
      title: 'Charging Stations',
      desc: 'OpenChargeMap locations paired with OCPP-ready simulated queue telemetry & ML wait forecasts.',
    },
    analytics: { title: 'AI & ML Analytics', desc: 'Scikit-learn RandomForest rate & queue-wait models vs. baselines.' },
    about: { title: 'About RouteVedas', desc: 'System architecture, live data sources, and transparent engineering scope.' },
  };

  return (
    <div className="app-shell min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        user={user}
        onOpenAuth={() => {
          setAuthModalInitialTab('login');
          setAuthModalOpen(true);
        }}
        onLogout={handleLogout}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          title={PAGE_META[activePage].title}
          description={PAGE_META[activePage].desc}
          apiOnline={apiOnline}
          apiLatencyMs={apiLatencyMs}
          liveTrafficEnabled={liveTrafficEnabled}
          demoScenario={scenario}
          theme={theme}
          onToggleTheme={toggleTheme}
          onRetryApi={refreshConnection}
        />

        <main className="flex-1 p-4 md:p-5 space-y-5 max-w-[1600px] w-full mx-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm flex items-center justify-between gap-2">
              <span>{error}</span>
              <button type="button" onClick={() => setError('')} className="text-xs underline">
                Dismiss
              </button>
            </div>
          )}

          {activePage === 'overview' && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-300 flex items-center justify-between">
                    <span>Backend API Status</span>
                    <Server className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-lg font-bold text-white">
                    {apiOnline ? 'Connected' : 'Waking Up...'}
                  </div>
                  <div className="text-[11px] text-emerald-400">
                    {apiLatencyMs !== null ? `Health latency: ${apiLatencyMs} ms` : 'Checking FastAPI...'}
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-300 flex items-center justify-between">
                    <span>Network EV Chargers</span>
                    <Zap className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-lg font-bold text-emerald-400">{networkStats.count} Hubs</div>
                  <div className="text-[11px] text-slate-300">
                    {networkStats.freePorts} free ports · Max {networkStats.maxKw} kW
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-300 flex items-center justify-between">
                    <span>Avg. ML Predicted Wait</span>
                    <Gauge className="w-4 h-4 text-sky-400" />
                  </div>
                  <div className="text-lg font-bold text-white">{networkStats.avgWait} min</div>
                  <div className="text-[11px] text-slate-300">Across visible corridor stations</div>
                </div>

                <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-300 flex items-center justify-between">
                    <span>Last Planned Route</span>
                    <Leaf className="w-4 h-4 text-teal-400" />
                  </div>
                  <div className="text-sm font-bold text-white truncate">
                    {plan ? `${origin} → ${destination}` : 'Pune → Mumbai (Ready)'}
                  </div>
                  <div className="text-[11px] text-emerald-400">
                    {activeRoute
                      ? `${activeRoute.predicted_energy_kwh} kWh · ${(activeRoute.distance_km * 0.16).toFixed(1)} kg CO₂ saved`
                      : 'Launch a scenario below'}
                  </div>
                </div>
              </div>

              {/* Active Data Sources */}
              <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                <h2 className="text-sm font-semibold text-white">Active Data Sources & Pipelines</h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                    <span className="text-slate-200 font-medium">TomTom Live Traffic</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${liveTrafficEnabled ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-300'}`}>
                      {liveTrafficEnabled ? 'Live Key Active' : 'OSRM Fallback'}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                    <span className="text-slate-200 font-medium">OSRM / ORS Routing</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400">Active</span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                    <span className="text-slate-200 font-medium">OpenChargeMap POIs</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400">Active + Curated</span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                    <span className="text-slate-200 font-medium">Open-Meteo Weather</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400">Live Temp</span>
                  </div>
                </div>
              </div>

              {/* Quick Scenario Launcher */}
              <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white">Quick Demo Scenario Launcher</h2>
                    <p className="text-xs text-slate-300">Jump straight into Journey Planner with a pre-configured EV scenario</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivePage('planner')}
                    className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs hover:bg-emerald-400 transition"
                  >
                    Open Journey Planner
                  </button>
                </div>
                <DemoSelector activeScenario={scenario} onSelect={launchScenarioFromOverview} />
              </div>
            </div>
          )}

          {activePage === 'history' && (
            <HistoryView
              user={user}
              journeys={journeys}
              onOpenAuth={() => {
                setAuthModalInitialTab('login');
                setAuthModalOpen(true);
              }}
              onReplayJourney={(j) => {
                if (j.origin) setOrigin(j.origin);
                if (j.destination) setDestination(j.destination);
                setActivePage('planner');
                if (j.origin && j.destination) {
                  runPlan(scenario, batteryPct, excludedIds, j.origin, j.destination);
                }
              }}
              onDeleteJourney={handleDeleteJourney}
            />
          )}

          {activePage === 'analytics' && (
            <>
              <AnalyticsView theme={theme} />
            </>
          )}

          {activePage === 'about' && (
            <div className="space-y-5">
              {/* System Architecture Diagram */}
              <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
                <h2 className="text-base font-semibold text-white">System Architecture</h2>
                <div className="grid md:grid-cols-4 gap-3 items-center text-xs">
                  <div className="p-4 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-1">
                    <div className="font-bold text-emerald-400">1. React + Vite UI</div>
                    <div className="text-slate-300">Leaflet live map, Recharts analytics, EV presets & Google Maps handoff.</div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-950 border border-sky-500/30 space-y-1">
                    <div className="font-bold text-sky-400">2. FastAPI Backend</div>
                    <div className="text-slate-300">Async routing, concurrent OCM station fetch & leg-by-leg SOC simulator.</div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-950 border border-amber-500/30 space-y-1">
                    <div className="font-bold text-amber-300">3. Dual RandomForest ML</div>
                    <div className="text-slate-300">Predicts kWh/km energy rate & charger queue wait time with cached models.</div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-950 border border-teal-500/30 space-y-1">
                    <div className="font-bold text-teal-400">4. Live APIs & SQLite</div>
                    <div className="text-slate-300">TomTom, OSRM, OpenChargeMap, Open-Meteo & /api/trip-feedback loop.</div>
                  </div>
                </div>
              </div>

              {/* Data Transparency & OCPP Digital Twin Framing */}
              <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-sm text-slate-200">
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Data Transparency & OCPP-Ready Digital Twin
                </h2>
                <p>
                  <strong>Real APIs:</strong> TomTom Live Traffic & Routing (when <code>TOMTOM_API_KEY</code> is set),
                  OpenRouteService / OSRM (turn-by-turn roads & elevation), OpenChargeMap (EV station locations & kW),
                  and Open-Meteo (live ambient temperature).
                </p>
                <p>
                  <strong>OCPP-Ready Queue Layer:</strong> Public charging networks lack open real-time port occupancy feeds,
                  so RouteVedas uses a deterministic time-varying digital twin layer (station ID + hour + demand) ready to
                  swap directly with live OCPP 2.0.1 webhooks.
                </p>
                <p>
                  <strong>Machine Learning:</strong> Two Scikit-learn RandomForestRegressor models trained on reproducible
                  physics-inspired datasets, evaluated against physics and mean baselines. Real trip logs from{' '}
                  <code>/api/trip-feedback</code> are stored in SQLite for future calibration.
                </p>
              </div>

              {/* Compact Tech Stack & Roadmap Row */}
              <div className="grid md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="font-semibold text-white">Tech Stack</div>
                  <div className="flex flex-wrap gap-1.5">
                    {['React 18 + TypeScript', 'Tailwind CSS', 'Leaflet Maps', 'Recharts', 'FastAPI Backend', 'Scikit-learn RF', 'SQLite'].map((t) => (
                      <span key={t} className="px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800 text-slate-300 font-medium">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="font-semibold text-white">Working PoC Features vs. Production Roadmap</div>
                  <div className="flex flex-wrap gap-1.5">
                    {['✓ Multi-Stop Highway Planner (PoC)', '✓ OCPP 2.0.1 Webhook Sim (PoC)', '✓ Slot Reservation Mock UPI (PoC)', '✓ BMS Telemetry Injector (PoC)'].map((r) => (
                      <span key={r} className="px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-medium">
                        {r}
                      </span>
                    ))}
                    {['Live CPO OCPP Contracts', 'BLE OBD-II Hardware Sync', 'Real UPI Settlement'].map((r) => (
                      <span key={r} className="px-2.5 py-1 rounded-md bg-slate-950 border border-slate-700 text-slate-300 font-medium">
                        Next: {r}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <CompetitorComparison />
            </div>
          )}

          {activePage === 'stations' && (
            <div className="space-y-4">
              {reservationToast && (
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-medium">
                  {reservationToast}
                </div>
              )}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDevSimulators((v) => !v)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-900 transition"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
                    Developer / Digital Twin Mode (OCPP Webhook &amp; BMS Simulator)
                  </span>
                  {showDevSimulators ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showDevSimulators && (
                  <div className="p-4 pt-2 border-t border-slate-800">
                    <OcppAndTelemetryPanel
                      stations={filteredStations}
                      onOcppUpdate={(stationId, freePorts, queueLen) => {
                        setOcppLocalOverrides((prev) => ({
                          ...prev,
                          [stationId]: { available_ports: freePorts, queue_length: queueLen },
                        }));
                        if (origin && destination) runPlan(scenario, batteryPct);
                      }}
                      onApplyTelemetry={(tel) => {
                        setInjectedTelemetry(tel);
                        setBatteryPct(Math.round(tel.soc_pct));
                        setHistoryToast(`Simulated BMS telemetry applied: ${tel.soc_pct}% SOC · ${tel.battery_temp_c}°C`);
                        window.setTimeout(() => setHistoryToast(''), 4000);
                      }}
                    />
                  </div>
                )}
              </div>
              {/* Filter & Sort Controls */}
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={stationQuery}
                    onChange={(e) => setStationQuery(e.target.value)}
                    placeholder="Search station name..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(
                    [
                      { id: 'all', label: 'All Stations' },
                      { id: 'available', label: 'Available Ports' },
                      { id: 'fast', label: '100+ kW Fast' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStationFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                        stationFilter === f.id
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-950 border border-slate-700 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <select
                    value={stationSort}
                    onChange={(e) => setStationSort(e.target.value as 'wait' | 'power' | 'name')}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
                  >
                    <option value="wait">Sort: Lowest Wait</option>
                    <option value="power">Sort: Highest Power (kW)</option>
                    <option value="name">Sort: Name (A–Z)</option>
                  </select>
                </div>
              </div>

              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredStations.map((rawS) => {
                  const ov = ocppLocalOverrides[rawS.id];
                  const s = ov
                    ? {
                        ...rawS,
                        available_ports: Math.min(rawS.total_ports, ov.available_ports),
                        queue_length: ov.queue_length,
                        predicted_wait_min:
                          ov.available_ports === 0
                            ? Math.max(rawS.predicted_wait_min, ov.queue_length * 8.5 + 12)
                            : Math.min(rawS.predicted_wait_min, 3.2),
                        data_label: 'Digital Twin Live Update (OCPP 2.0.1 Sim)',
                      }
                    : rawS;
                  const status =
                    s.available_ports === 0 || s.queue_length > 0
                      ? { label: 'Busy', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30', bar: 'bg-rose-500' }
                      : s.available_ports <= 1 || s.predicted_wait_min >= 5
                      ? { label: 'Moderate', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30', bar: 'bg-amber-400' }
                      : { label: 'Available', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', bar: 'bg-emerald-500' };
                  const occPct = Math.round(((s.total_ports - s.available_ports) / Math.max(s.total_ports, 1)) * 100);
                  return (
                    <div key={s.id} className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="font-semibold text-white text-sm">{s.name}</div>
                          <div className="text-xs text-slate-300">
                            Lat {s.lat.toFixed(4)}, Lon {s.lon.toFixed(4)}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            {s.power_kw} kW
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${status.cls}`}>
                            {status.label}
                          </span>
                        </div>
                      </div>

                      {/* Port Occupancy Bar */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-slate-300">
                          <span>Port Occupancy</span>
                          <span>{s.available_ports}/{s.total_ports} available</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-950 overflow-hidden">
                          <div className={`h-full ${status.bar} rounded-full`} style={{ width: `${occPct}%` }} />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="p-2 rounded bg-slate-950 border border-slate-800">
                          <div className="text-slate-300">Ports</div>
                          <div className="font-semibold text-white">
                            {s.available_ports}/{s.total_ports}
                          </div>
                        </div>
                        <div className="p-2 rounded bg-slate-950 border border-slate-800">
                          <div className="text-slate-300">Queue</div>
                          <div className="font-semibold text-white">{s.queue_length}</div>
                        </div>
                        <div className="p-2 rounded bg-slate-950 border border-slate-800">
                          <div className="text-slate-300">ML Wait</div>
                          <div className="font-semibold text-amber-300">{s.predicted_wait_min} min</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 pt-1">
                        <span>{s.data_label || (s.is_simulated ? 'OCPP-Ready Simulated' : 'OpenChargeMap Live')}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await fetch(`${API_BASE}/reservations`, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    station_id: s.id,
                                    station_name: s.name,
                                    arrival_eta_min: activeRoute ? Math.round(activeRoute.drive_time_min * 0.5) : 45,
                                    power_kw: s.power_kw,
                                    amount_inr: 199,
                                  }),
                                });
                                if (!res.ok) throw new Error('Reservation failed');
                                const data = await res.json();
                                setReservationToast(
                                  `Confirmed (Simulated): ${data.booking_id} at ${s.name} · ETA ${data.arrival_eta_min} min · Ref ${data.upi_ref} (₹${data.amount_inr} mock hold)`
                                );
                              } catch {
                                setReservationToast('Could not reach backend /api/reservations.');
                              }
                            }}
                            className="px-2 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-semibold hover:bg-amber-500/25 transition"
                          >
                            Reserve Slot (Simulated)
                          </button>
                          <button
                          type="button"
                          onClick={() => {
                            const coordDest = `${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`;
                            setDestination(coordDest);
                            setActivePage('planner');
                            runPlan(scenario, batteryPct, excludedIds, origin, coordDest);
                          }}
                          className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-semibold"
                        >
                          <span>Navigate</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activePage === 'planner' && (
            <div className="space-y-4">
              {historyToast && (
                <div className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-semibold">
                  {historyToast}
                </div>
              )}
              {injectedTelemetry && (
                <div className="px-4 py-2 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-200 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <b>Simulated BMS/OBD-II Active:</b> {injectedTelemetry.soc_pct}% SOC · {injectedTelemetry.battery_temp_c}°C · {injectedTelemetry.voltage_v}V · {injectedTelemetry.power_kw} kW ({injectedTelemetry.health_note})
                  </span>
                  <button
                    type="button"
                    onClick={() => setInjectedTelemetry(null)}
                    className="text-sky-300 underline hover:text-white"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <LiveTrackerBar
                routeGeometry={activeRoute?.geometry || []}
                originName={origin}
                destinationName={destination}
                startBatteryPct={batteryPct}
                kwhPerKm={
                  activeRoute && activeRoute.distance_km > 0
                    ? activeRoute.predicted_energy_kwh / activeRoute.distance_km
                    : undefined
                }
                batteryCapacityKwh={capacity}
                onSaveLiveTrip={handleSaveJourney}
              />
              {/* Top Quick Bar: Live Traffic Badge + Weather/Elevation Strip + Demo Presets */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {!apiOnline ? (
                    <button
                      type="button"
                      onClick={refreshConnection}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25 transition"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>Offline · Retry</span>
                    </button>
                  ) : plan?.traffic_status === 'live' ? (
                    <span
                      title={plan.traffic_reason || 'Live TomTom traffic'}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>
                        Live traffic
                        {plan.traffic_last_updated
                          ? ` · Updated ${new Date(plan.traffic_last_updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                          : ''}
                      </span>
                    </span>
                  ) : (
                    <span
                      title={plan?.traffic_reason || 'Live data unavailable, using typical traffic for this time'}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold bg-amber-500/15 border-amber-500/40 text-amber-300"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>Estimated traffic · Live data unavailable, using typical traffic for this time</span>
                    </span>
                  )}
                  {plan?.live_temperature_c !== undefined && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-200">
                      <CloudSun className="w-3.5 h-3.5 text-amber-300" />
                      Open-Meteo: {plan.live_temperature_c}°C
                    </span>
                  )}
                  {activeRoute && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-200">
                      <Mountain className="w-3.5 h-3.5 text-sky-400" />
                      Elevation Gain: {activeRoute.elevation_gain_m} m
                    </span>
                  )}
                </div>
                <DemoSelector
                  activeScenario={scenario}
                  onSelect={(sc, pct, cfg) => {
                    setScenario(sc);
                    setBatteryPct(pct);
                    const nextOrigin = cfg?.origin || origin || 'Pune';
                    const nextDest = cfg?.destination || destination || 'Mumbai';
                    if (cfg) {
                      setOrigin(cfg.origin);
                      setDestination(cfg.destination);
                      setAcOn(cfg.acOn);
                      setTrafficMode(cfg.trafficMode);
                      setTrafficLevel(cfg.trafficLevel);
                    } else if (sc === 'heavy_traffic') {
                      setTrafficMode('simulated');
                      setTrafficLevel('high');
                      setAcOn(true);
                    } else {
                      setTrafficMode('simulated');
                      setTrafficLevel('medium');
                    }
                    setExcludedIds([]);
                    setPlan(null);
                    setSelectedRouteId(null);
                    runPlan(
                      cfg?.backendScenario || sc,
                      pct,
                      [],
                      nextOrigin,
                      nextDest,
                      cfg
                        ? { acOn: cfg.acOn, trafficMode: cfg.trafficMode, trafficLevel: cfg.trafficLevel }
                        : { trafficMode: 'simulated', trafficLevel: sc === 'heavy_traffic' ? 'high' : 'medium', acOn: sc === 'heavy_traffic' }
                    );
                  }}
                />
              </div>

              {/* Infeasible Recovery Banner */}
              {activeRoute && !activeRoute.is_feasible && (
                <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-rose-100">
                        Battery Reserve Alert: Route cannot complete at {batteryPct}% SOC
                      </div>
                      <div className="mt-0.5">
                        {activeRoute.recovery_suggestion
                          ? `Nearest reachable charger: ${activeRoute.recovery_suggestion.nearest_station_name} (${activeRoute.recovery_suggestion.nearest_station_kw ?? 50} kW) — add at least +${activeRoute.recovery_suggestion.min_charge_needed_kwh} kWh to close the ${activeRoute.recovery_suggestion.gap_km} km gap.`
                          : activeRoute.warnings[0]}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setScenario('low_battery');
                      setBatteryPct(25);
                      runPlan('low_battery', 25);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold hover:bg-emerald-400 transition"
                  >
                    Try 25% + Charging Stop
                  </button>
                </div>
              )}

              {/* Split View: Collapsible Planner Sidebar + Interactive Map */}
              <div className="relative flex flex-col lg:flex-row gap-4 items-stretch">
                {plannerOpen ? (
                  <div className="w-full lg:w-[410px] shrink-0 rounded-2xl bg-slate-900/95 border border-slate-800 shadow-2xl flex flex-col max-h-[760px]">
                    <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Navigation className="w-4 h-4 text-emerald-400" />
                        <span className="font-bold text-sm text-white">Route & Directions</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPlannerOpen(false)}
                        className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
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
                          className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 hover:border-slate-700 transition"
                        >
                          <span className="flex items-center gap-2">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                            EV: <strong>{batteryPct}%</strong> · {capacity} kWh ·{' '}
                            {plan?.traffic_status === 'live' ? 'Live traffic' : 'Estimated traffic'}
                          </span>
                          {showEvSettings ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>

                        {showEvSettings && (
                          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 text-xs">
                            <label className="block">
                              Choose your electric vehicle
                              <select
                                value={selectedVehicle}
                                onChange={(e) => {
                                  const name = e.target.value;
                                  setSelectedVehicle(name);
                                  const preset = VEHICLE_PRESETS.find((v) => v.name === name);
                                  if (preset && preset.capacityKwh > 0 && preset.kmPerKwh > 0) {
                                    setCapacity(preset.capacityKwh);
                                    setEfficiency(preset.kmPerKwh);
                                  }
                                }}
                                className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs"
                              >
                                <option value="Custom">Custom EV (enter manually)</option>
                                {VEHICLE_PRESETS.map((v) => (
                                  <option key={v.name} value={v.name}>
                                    {v.name}
                                  </option>
                                ))}
                              </select>
                            </label>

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
                                  onChange={(e) => {
                                    setCapacity(+e.target.value);
                                    setSelectedVehicle('Custom');
                                  }}
                                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
                                />
                              </label>
                              <label>
                                Efficiency (km/kWh)
                                <input
                                  type="number"
                                  value={efficiency}
                                  onChange={(e) => {
                                    setEfficiency(+e.target.value);
                                    setSelectedVehicle('Custom');
                                  }}
                                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
                                />
                              </label>
                            </div>
                            <ReserveSOCSlider value={reservePct} onChange={setReservePct} />

                            <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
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

                        <div className="sticky bottom-0 z-10 pt-2 pb-1 bg-slate-900/95 backdrop-blur-sm">
                          <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-bold text-sm shadow-lg transition disabled:opacity-60"
                          >
                            {loading ? 'Finding Live Route...' : 'Get Directions & EV Route'}
                          </button>
                        </div>
                      </form>

                      {/* Sidebar Tabs for Results */}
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
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>

                          {plannerTab === 'summary' && (
                            <div className="space-y-2.5 text-xs">
                              {/* Recommended Charging Stop Card */}
                              {activeRoute.charging_stops.length > 0 && (
                                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 space-y-2">
                                  <div className="flex justify-between items-center">
                                    <span className="font-bold text-amber-100 flex items-center gap-1.5">
                                      <Zap className="w-3.5 h-3.5 text-amber-400" />
                                      Recommended Charging Stop ({activeRoute.charging_stops.length})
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
                                      Avoid & Replan
                                    </button>
                                  </div>
                                  {activeRoute.charging_stops.map((st, idx) => (
                                    <div key={st.id} className="p-2 rounded-lg bg-slate-950/70 border border-amber-500/20 space-y-1 text-[11px]">
                                      <div className="font-semibold text-white">
                                        {idx + 1}. {st.name} ({st.power_kw} kW)
                                      </div>
                                      <div className="text-slate-200">
                                        Ports: {st.available_ports}/{st.total_ports} · Queue: {st.queue_length} · ML Wait: {st.predicted_wait_min} min
                                      </div>
                                      <div className="text-emerald-300">
                                        Arrival {st.arrival_pct ?? '—'}% → Target {st.departure_pct ?? '—'}% · Charge {st.charge_time_min ?? '—'} min (@ {st.route_km ?? '—'} km)
                                      </div>
                                      {st.selection_reason && (
                                        <div className="text-[10px] text-amber-200/90">{st.selection_reason}</div>
                                      )}
                                      {st.top_candidates && st.top_candidates.length > 0 && (
                                        <div className="mt-1.5 pt-1.5 border-t border-amber-500/20 space-y-1">
                                          <div className="text-[10px] font-semibold text-amber-100">Why this charger? (Top 3)</div>
                                          <div className="space-y-0.5 text-[10px]">
                                            {st.top_candidates.map((c) => (
                                              <div
                                                key={c.id || c.name}
                                                className={`flex items-center justify-between gap-1 px-1.5 py-0.5 rounded ${
                                                  c.selected ? 'bg-emerald-500/20 text-emerald-200 font-semibold' : 'text-slate-300'
                                                }`}
                                              >
                                                <span className="truncate">{c.name}</span>
                                                <span className="shrink-0 tabular-nums">
                                                  {c.detour_min}m+{c.wait_min}m+{c.charge_min}m = {c.total_min}m
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Why This Route */}
                              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-[11px]">
                                <div className="font-semibold text-white">Why this route ({activeRoute.name})</div>
                                <ul className="space-y-1 text-slate-300 list-disc pl-4">
                                  <li>Composite score: <b className="text-emerald-400">{activeRoute.optimization_score}/100</b></li>
                                  <li>Arrival battery: <b className="text-sky-400">{activeRoute.arrival_battery_pct}%</b> (reserve floor {reservePct}%)</li>
                                  <li>{activeRoute.traffic_status === 'live' ? 'Live' : 'Estimated'} traffic delay: <b className="text-amber-300">+{activeRoute.traffic_delay_min} min</b></li>
                                  <li>Status: <b className={activeRoute.is_feasible ? 'text-emerald-400' : 'text-rose-400'}>{activeRoute.is_feasible ? (activeRoute.charging_stops.length > 0 ? 'Feasible with charging stop' : 'Directly feasible') : 'Requires charge before trip'}</b></li>
                                </ul>
                              </div>

                              {/* Energy & Cost Breakdown */}
                              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                                    <Leaf className="w-3.5 h-3.5" />
                                    Energy & Cost Breakdown
                                  </span>
                                  <a
                                    href={`https://www.google.com/maps/dir/?api=1&origin=${plan.origin.lat},${plan.origin.lon}&destination=${plan.destination.lat},${plan.destination.lon}${activeRoute.charging_stops[0] ? `&waypoints=${activeRoute.charging_stops[0].lat},${activeRoute.charging_stops[0].lon}` : ''}&travelmode=driving`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 text-slate-950 font-bold text-[11px] hover:bg-sky-400 transition shrink-0"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    Google Maps
                                  </a>
                                </div>

                                {activeRoute.energy_breakdown && (
                                  <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-200">
                                    <div className="p-1.5 rounded bg-slate-950 border border-slate-800 flex justify-between">
                                      <span>Base Propulsion</span>
                                      <b>{activeRoute.energy_breakdown.base_propulsion_kwh} kWh</b>
                                    </div>
                                    <div className="p-1.5 rounded bg-slate-950 border border-slate-800 flex justify-between">
                                      <span>Elevation</span>
                                      <b>+{activeRoute.energy_breakdown.elevation_kwh} kWh</b>
                                    </div>
                                    <div className="p-1.5 rounded bg-slate-950 border border-slate-800 flex justify-between">
                                      <span>Traffic Penalty</span>
                                      <b>+{activeRoute.energy_breakdown.traffic_penalty_kwh} kWh</b>
                                    </div>
                                    <div className="p-1.5 rounded bg-slate-950 border border-slate-800 flex justify-between">
                                      <span>Cabin AC / Thermal</span>
                                      <b>+{activeRoute.energy_breakdown.thermal_ac_kwh} kWh</b>
                                    </div>
                                  </div>
                                )}

                                <div className="grid grid-cols-3 gap-1.5 text-center">
                                  <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-800">
                                    <div className="text-[10px] text-slate-300">EV Cost</div>
                                    <div className="font-bold text-white">₹{Math.round(activeRoute.predicted_energy_kwh * EV_TARIFF_INR_PER_KWH)}</div>
                                  </div>
                                  <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-800">
                                    <div className="text-[10px] text-slate-300">Money Saved</div>
                                    <div className="font-bold text-emerald-400">
                                      ₹{Math.max(0, Math.round((activeRoute.distance_km / PETROL_EFFICIENCY_KM_PER_L) * PETROL_PRICE_INR_PER_L - activeRoute.predicted_energy_kwh * EV_TARIFF_INR_PER_KWH))}
                                    </div>
                                  </div>
                                  <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-800">
                                    <div className="text-[10px] text-slate-300">CO₂ Saved</div>
                                    <div className="font-bold text-teal-400">{(activeRoute.distance_km * 0.16).toFixed(1)} kg</div>
                                  </div>
                                </div>
                                <p className="text-[10px] text-slate-400">
                                  Assumed tariff ₹{EV_TARIFF_INR_PER_KWH}/kWh; petrol ₹{PETROL_PRICE_INR_PER_L}/L at {PETROL_EFFICIENCY_KM_PER_L} km/L
                                </p>
                              </div>

                              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                                <div className="font-bold text-emerald-400">AI Route Insights</div>
                                {plan.explanation.map((line, i) => (
                                  <div key={i} className="text-slate-200">
                                    • {line}
                                  </div>
                                ))}
                              </div>

                              {/* ML Trip Feedback Logger */}
                              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                                <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                                  <Database className="w-3.5 h-3.5 text-sky-400" />
                                  Log Actual Trip Energy (ML Feedback)
                                </div>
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

                              {activeRoute.districts_passed && activeRoute.districts_passed.length > 0 && (
                                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200">
                                  🛣️ <strong>Corridor:</strong> {activeRoute.districts_passed.join(' → ')}
                                </div>
                              )}
                            </div>
                          )}

                          {plannerTab === 'directions' && (
                            <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                              {(activeRoute.directions || []).length === 0 ? (
                                <div className="text-xs text-slate-300 p-2">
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
                                    <span className="text-[11px] text-slate-300 shrink-0">
                                      {step.distance_km} km
                                    </span>
                                  </div>
                                ))
                              )}
                            </div>
                          )}

                          {plannerTab === 'chargers' && (
                            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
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
                                  <div className="flex items-center justify-between text-[11px] text-slate-300">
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
                    heightClass="h-[600px] lg:h-[760px]"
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
                  <div className="grid md:grid-cols-3 gap-4">
                    {plan.routes.map((route) => (
                      <RouteCardEnhanced
                        key={route.id}
                        route={route}
                        selected={route.id === selectedRouteId}
                        onSelect={setSelectedRouteId}
                      />
                    ))}
                  </div>
                  {activeRoute && (
                    <BatteryPanel
                      route={activeRoute}
                      batteryPct={batteryPct}
                      capacityKwh={capacity}
                      reservePct={reservePct}
                    />
                  )}
                  <ComparisonChart routes={plan.routes} theme={theme} />
                  <NaiveVsRouteVedas
                    routes={plan.routes}
                    recommendedRouteId={plan.recommended_route_id}
                    startBatteryPct={planBatteryPct}
                    reservePct={reservePct}
                    optimizationObjective={plan.optimization_objective}
                  />
                  <MultiStopPlanner
                    origin={origin}
                    destination={destination}
                    batteryPct={batteryPct}
                    capacityKwh={capacity}
                    efficiencyKmPerKwh={efficiency}
                    reservePct={reservePct}
                    acOn={acOn}
                  />
                </div>
              )}
            </div>
          )}
        </main>
      </div>
          <AuthModal
        open={authModalOpen}
        initialTab={authModalInitialTab}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
