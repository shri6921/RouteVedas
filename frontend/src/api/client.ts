import { ChargingStation, RoutePlanResponse } from '../types/route';

export const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api';

export interface PlanRequest {
  origin: string;
  destination: string;
  battery_pct: number;
  battery_capacity_kwh: number;
  efficiency_km_per_kwh: number;
  min_reserve_pct: number;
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
