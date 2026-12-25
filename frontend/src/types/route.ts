export interface DirectionStep {
  instruction: string;
  distance_km: number;
  duration_min: number;
  road_name: string;
}

export interface TopCandidate {
  id: string;
  name: string;
  power_kw: number;
  available_ports?: number;
  total_ports?: number;
  detour_min: number;
  wait_min: number;
  charge_min: number;
  total_min: number;
  selected: boolean;
  rejected_reason?: string;
}

export interface ChargingStation {
  id: string;
  name: string;
  lat: number;
  lon: number;
  total_ports: number;
  available_ports: number;
  queue_length: number;
  power_kw: number;
  predicted_wait_min: number;
  wait_std_min?: number | null;
  wait_p10_min?: number | null;
  wait_p90_min?: number | null;
  route_km?: number;
  arrival_pct?: number;
  departure_pct?: number;
  charge_time_min?: number;
  detour_km?: number;
  detour_min?: number;
  selection_reason?: string;
  rejected_reason?: string;
  top_candidates?: TopCandidate[];
  is_simulated: boolean;
  data_label: string;
}

export interface EnergyBreakdown {
  base_propulsion_kwh: number;
  elevation_kwh: number;
  traffic_penalty_kwh: number;
  thermal_ac_kwh: number;
}

export interface RecoverySuggestion {
  farthest_km: number;
  gap_km: number;
  min_charge_needed_kwh: number;
  nearest_station_name: string;
  nearest_station_km?: number | null;
  nearest_station_kw?: number | null;
}

export interface RouteOption {
  id: string;
  name: string;
  labels?: string[];
  distance_km: number;
  drive_time_min: number;
  base_drive_time_min?: number;
  traffic_delay_min?: number;
  traffic_density: number;
  traffic_source?: string;
  traffic_status?: 'live' | 'estimated';
  traffic_reason?: string;
  traffic_last_updated?: string;
  elevation_gain_m: number;
  predicted_energy_kwh: number;
  energy_std_kwh?: number | null;
  energy_p10_kwh?: number | null;
  energy_p90_kwh?: number | null;
  energy_added_kwh?: number;
  battery_used_pct: number;
  arrival_battery_pct: number;
  is_feasible: boolean;
  charging_stops: ChargingStation[];
  nearby_stations?: ChargingStation[];
  directions?: DirectionStep[];
  charging_time_min: number;
  waiting_time_min: number;
  total_time_min: number;
  optimization_score: number;
  is_recommended: boolean;
  warnings: string[];
  districts_passed?: string[];
  energy_breakdown?: EnergyBreakdown | null;
  recovery_suggestion?: RecoverySuggestion | null;
  soc_profile?: { km: number; soc: number; elevation_delta_m?: number; station?: string }[];
  geometry: [number, number][];
  physics?: { climb_kwh: number; regen_recovered_kwh: number; net_elevation_kwh: number };
  temperature?: { temp_factor: number; usable_kwh: number; impact_pct: number; note: string };
  economics?: { estimated_cost_inr: number; petrol_equivalent_inr: number; savings_inr: number };
  carbon?: { ev_co2_kg: number; petrol_co2_kg: number; co2_saved_kg: number; trees_equivalent: number };
}

export interface RoutePlanResponse {
  origin: { name: string; lat: number; lon: number };
  destination: { name: string; lat: number; lon: number };
  available_range_km: number;
  recommended_route_id: string;
  optimization_objective?: string;
  traffic_source?: string;
  traffic_status?: 'live' | 'estimated';
  traffic_reason?: string;
  traffic_last_updated?: string;
  live_temperature_c?: number;
  explanation: string[];
  routes: RouteOption[];
}
