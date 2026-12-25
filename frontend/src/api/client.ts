import { ChargingStation, RoutePlanResponse } from '../types/route';

export const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api';

export interface PlanRequest {
  origin: string;
  destination: string;
  battery_pct: number;
  battery_capacity_kwh: number;
  efficiency_km_per_kwh: number;
  min_reserve_pct: number;
  reserve_soc?: number;
  temperature_c: number;
  traffic_mode: 'live' | 'simulated';
  traffic_level: string;
  ac_on: boolean;
  excluded_station_ids?: string[];
  demo_scenario: string;
}

export interface ClientConfig {
  has_tomtom_key: boolean;
  tomtom_tile_key: string;
}

export async function checkHealth(): Promise<{ ok: boolean; live_traffic_enabled?: boolean }> {
  try {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return { ok: true, live_traffic_enabled: Boolean(data.live_traffic_enabled) };
  } catch {
    return { ok: false };
  }
}

export async function fetchConfig(): Promise<ClientConfig> {
  try {
    const res = await fetch(`${API_BASE}/config`);
    if (!res.ok) return { has_tomtom_key: false, tomtom_tile_key: '' };
    return await res.json();
  } catch {
    return { has_tomtom_key: false, tomtom_tile_key: '' };
  }
}

const SUG_CACHE = new Map<string, { name: string; lat?: number; lon?: number }[]>();

export function fetchSuggestionsFast(
  q: string,
  onUpdate: (items: { name: string; lat?: number; lon?: number }[]) => void,
  signal?: AbortSignal
): void {
  const query = q.trim();
  if (query.length < 2) {
    onUpdate([]);
    return;
  }

  const cacheKey = query.toLowerCase();
  const cached = SUG_CACHE.get(cacheKey);
  if (cached) {
    onUpdate(cached);
    return;
  }

  const results: { name: string; lat?: number; lon?: number }[] = [];
  const seen = new Set<string>();
  const pushItems = (items: { name: string; lat?: number; lon?: number }[]) => {
    if (signal?.aborted) return;
    let changed = false;
    for (const item of items) {
      const k = item.name.trim().toLowerCase();
      if (k && !seen.has(k) && results.length < 8) {
        seen.add(k);
        results.push(item);
        changed = true;
      }
    }
    if (changed) {
      const snap = [...results];
      SUG_CACHE.set(cacheKey, snap);
      onUpdate(snap);
    }
  };

  const withTimeout = (url: string) => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 2000);
    if (signal) {
      signal.addEventListener('abort', () => ctrl.abort(), { once: true });
    }
    return fetch(url, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .finally(() => window.clearTimeout(timer));
  };

  // 1. Esri World Suggest (fastest for small POIs, colleges, streets)
  withTimeout(
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/suggest?text=${encodeURIComponent(query)}&f=json&maxSuggestions=6&location=73.8567,18.5204`
  )
    .then((data) => {
      if (data?.suggestions) {
        pushItems(data.suggestions.filter((s: { text?: string }) => s.text).map((s: { text: string }) => ({ name: s.text })));
      }
    })
    .catch(() => {});

  // 2. Photon (OpenStreetMap)
  withTimeout(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6&lat=18.5204&lon=73.8567`
  )
    .then((data) => {
      if (data?.features) {
        const items = data.features
          .map((f: { properties?: Record<string, string>; geometry?: { coordinates?: number[] } }) => {
            const p = f.properties || {};
            const coords = f.geometry?.coordinates;
            const parts = Array.from(
              new Set([p.name, p.street, p.district || p.suburb, p.city || p.town || p.village, p.state].filter(Boolean))
            );
            return parts.length && coords ? { name: parts.join(', '), lat: coords[1], lon: coords[0] } : null;
          })
          .filter(Boolean) as { name: string; lat?: number; lon?: number }[];
        pushItems(items);
      }
    })
    .catch(() => {});

  // 3. Backend local curated + Open-Meteo
  withTimeout(`${API_BASE}/suggest?q=${encodeURIComponent(query)}`)
    .then((data) => {
      if (data?.suggestions) pushItems(data.suggestions);
    })
    .catch(() => {});
}

export async function fetchNearbyStations(lat: number, lon: number, radiusKm = 20): Promise<ChargingStation[]> {
  try {
    const res = await fetch(`${API_BASE}/stations/nearby?lat=${lat}&lon=${lon}&radius_km=${radiusKm}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.stations || [];
  } catch {
    return [];
  }
}

export async function planRoute(payload: PlanRequest): Promise<RoutePlanResponse> {
  const res = await fetch(`${API_BASE}/plan-route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to plan route');
  }
  return res.json();
}

export interface TripFeedbackPayload {
  distance_km: number;
  avg_speed_kmh: number;
  traffic_density: number;
  elevation_gain_m: number;
  temperature_c: number;
  predicted_kwh: number;
  actual_kwh: number;
}

export async function submitTripFeedback(payload: TripFeedbackPayload): Promise<{ status: string; total_feedback_logs: number }> {
  const res = await fetch(`${API_BASE}/trip-feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to log feedback');
  return res.json();
}

// ==================== AUTH & JOURNEY HISTORY API ====================
export interface AuthUser {
  id: number;
  name: string;
  email: string;
  is_demo: boolean;
  created_at?: string;
}

export interface JourneyRecord {
  id: number;
  user_id?: number;
  title: string;
  origin: string;
  destination: string;
  mode: 'planned' | 'live' | 'simulated' | string;
  distance_km: number;
  duration_min: number;
  avg_speed_kmh: number;
  energy_kwh: number;
  fuel_saved_inr: number;
  co2_saved_kg: number;
  notes: string;
  geometry: [number, number][];
  created_at: string;
}

const TOKEN_KEY = 'routevedas_auth_token';

export function getStoredToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

export async function authSignup(name: string, email: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(`${API_BASE}/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || 'Signup failed');
  setStoredToken(data.token);
  return data;
}

export async function authLogin(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || 'Login failed');
  setStoredToken(data.token);
  return data;
}

export async function authDemo(): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(`${API_BASE}/auth/demo`, { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || 'Demo login failed');
  setStoredToken(data.token);
  return data;
}

export async function authMe(): Promise<AuthUser | null> {
  const token = getStoredToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE}/auth/me`, { headers: authHeaders() });
    if (!res.ok) return null;
    const data = await res.json();
    return data.user || null;
  } catch {
    return null;
  }
}

export async function fetchJourneys(): Promise<JourneyRecord[]> {
  const res = await fetch(`${API_BASE}/journeys`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to load journey history');
  const data = await res.json();
  return data.journeys || [];
}

export async function saveJourneyApi(payload: Omit<JourneyRecord, 'id' | 'created_at' | 'user_id'>): Promise<JourneyRecord> {
  const res = await fetch(`${API_BASE}/journeys`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || 'Failed to save journey');
  return data.journey;
}

export async function deleteJourneyApi(journeyId: number): Promise<void> {
  const res = await fetch(`${API_BASE}/journeys/${journeyId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to delete journey');
}

// ==================== REVERSE GEOCODING (Real Address Name) ====================
export async function reverseGeocode(lat: number, lon: number): Promise<string> {
  const fetchWithTimeout = async (url: string, ms = 3500) => {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(t);
    }
  };

  // 1. Esri World Reverse Geocode (fast, accurate for Indian streets & colleges)
  const esri = await fetchWithTimeout(
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?location=${lon},${lat}&f=json`
  );
  if (esri?.address) {
    const a = esri.address;
    const parts = Array.from(
      new Set([a.Neighborhood || a.District || a.Address, a.City || a.Subregion, a.Region].filter(Boolean))
    );
    if (parts.length > 0) return parts.join(', ');
    if (a.LongLabel) return String(a.LongLabel).replace(/, IND$/, '');
  }

  // 2. OpenStreetMap Nominatim
  const nom = await fetchWithTimeout(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=en`
  );
  if (nom?.address) {
    const a = nom.address;
    const parts = Array.from(
      new Set(
        [
          a.suburb || a.neighbourhood || a.village || a.road,
          a.city || a.town || a.state_district,
          a.state,
        ].filter(Boolean)
      )
    );
    if (parts.length > 0) return parts.join(', ');
  }

  // 3. BigDataCloud free client-side reverse geocode
  const bdc = await fetchWithTimeout(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`
  );
  if (bdc) {
    const parts = Array.from(
      new Set([bdc.locality, bdc.city, bdc.principalSubdivision].filter(Boolean))
    );
    if (parts.length > 0) return parts.join(', ');
  }

  // Fallback only if all 3 providers fail
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

export interface RealValidationMetrics {
  mae_kwh: number | null;
  mape_pct: number | null;
  r2: number | null;
}

export interface RealValidationData {
  available: boolean;
  dataset?: string;
  dataset_citation?: string;
  dataset_url?: string;
  license?: string;
  trip_count?: number;
  vehicle_count?: number;
  low_sample_warning?: boolean;
  elevation_api_used?: boolean;
  uncalibrated?: RealValidationMetrics;
  baseline?: RealValidationMetrics;
  calibrated?: RealValidationMetrics & {
    scale_factor?: number | null;
    train_trips?: number;
    holdout_trips?: number;
  };
  notes?: string[];
}

export async function fetchRealValidation(): Promise<RealValidationData> {
  try {
    const res = await fetch(`${API_BASE}/ml/real-validation`);
    if (!res.ok) return { available: false };
    return await res.json();
  } catch {
    return { available: false };
  }
}
