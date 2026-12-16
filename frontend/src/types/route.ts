export interface DirectionStep {
  instruction: string;
  distance_km: number;
  duration_min: number;
  road_name: string;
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
  route_km?: number;
  arrival_pct?: number;
  departure_pct?: number;
  charge_time_min?: number;
  is_simulated: boolean;
  data_label: string;
}

export interface RouteOption {
  id: string;
  name: string;
  distance_km: number;
  drive_time_min: number;
  base_drive_time_min?: number;
  traffic_delay_min?: number;
  traffic_density: number;
  traffic_source?: string;
  elevation_gain_m: number;
  predicted_energy_kwh: number;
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
  geometry: [number, number][];
}

export interface RoutePlanResponse {
  origin: { name: string; lat: number; lon: number };
  destination: { name: string; lat: number; lon: number };
  available_range_km: number;
  recommended_route_id: string;
  traffic_source?: string;
  live_temperature_c?: number;
  explanation: string[];
  routes: RouteOption[];
}
