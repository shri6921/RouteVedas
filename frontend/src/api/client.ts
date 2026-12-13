import { RoutePlanResponse } from '../types/route';

const envViteApiUrl = (
  import.meta as unknown as { env?: Record<string, string | undefined> }
).env?.VITE_API_URL;
const rawBase = envViteApiUrl || 'https://routevedas.onrender.com';
export const API_ORIGIN = rawBase.replace(/\/+$/, '');
export const API_BASE = `${API_ORIGIN}/api`;

export interface PlanRequest {
  origin: string;
  destination: string;
  battery_pct: number;
  battery_capacity_kwh: number;
  efficiency_km_per_kwh: number;
  min_reserve_pct: number;
  temperature_c: number;
  traffic_level: string;
  ac_on: boolean;
  excluded_station_ids?: string[];
  demo_scenario: string;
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
