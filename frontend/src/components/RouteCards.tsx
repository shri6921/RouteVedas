import React from 'react';

// Interface matches what your backend now returns after Phase 2
interface RoutePhysics {
  climb_kwh: number;
  regen_recovered_kwh: number;
  net_elevation_kwh: number;
}

interface RouteTemperature {
  temp_factor: number;
  usable_kwh: number;
  impact_pct: number;
  note: string;
}

interface RouteEconomics {
  estimated_cost_inr: number;
  petrol_equivalent_inr: number;
  savings_inr: number;
}

interface RouteCarbon {
  ev_co2_kg: number;
  petrol_co2_kg: number;
  co2_saved_kg: number;
  trees_equivalent: number;
}

export interface EnhancedRoute {
  name?: string;
  label?: string;
  distance_km: number;
  energy_kwh: number;
  total_time_min?: number;
  drive_time_min?: number;
  physics?: RoutePhysics;
  temperature?: RouteTemperature;
  economics?: RouteEconomics;
  carbon?: RouteCarbon;
  // Keep existing fields your old RouteCard uses
  [key: string]: any;
}

interface Props {
  route: EnhancedRoute;
  isRecommended?: boolean;
  onClick?: () => void;
}

export const RouteCardEnhanced: React.FC<Props> = ({ route, isRecommended, onClick }) => {
  const displayName = route.name || route.label || 'Route';

  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-xl shadow-lg p-6 border-2 transition-all cursor-pointer hover:shadow-xl ${
        isRecommended
          ? 'border-green-500 ring-2 ring-green-200'
          : 'border-gray-100 hover:border-blue-300'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold text-gray-800">
          {isRecommended && <span className="text-green-600 mr-2">⭐</span>}
          {displayName}
        </h3>
        {isRecommended && (
          <span className="bg-green-100 text-green-800 text-xs font-semibold px-2 py-1 rounded">
            RECOMMENDED
          </span>
        )}
      </div>

      {/* Core Metrics Grid */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="bg-blue-50 rounded-lg p-3 text-center">
          <div className="text-xs text-blue-600 font-medium">Distance</div>
          <div className="text-lg font-bold text-blue-900">
            {route.distance_km.toFixed(0)} km
          </div>
        </div>
        <div className="bg-purple-50 rounded-lg p-3 text-center">
          <div className="text-xs text-purple-600 font-medium">Energy</div>
          <div className="text-lg font-bold text-purple-900">
            {route.energy_kwh.toFixed(1)} kWh
          </div>
        </div>
        <div className="bg-orange-50 rounded-lg p-3 text-center">
          <div className="text-xs text-orange-600 font-medium">Time</div>
          <div className="text-lg font-bold text-orange-900">
            {(route.total_time_min || route.drive_time_min || 0).toFixed(0)} min
          </div>
        </div>
      </div>

      {/* Regenerative Braking Badge */}
      {route.physics && route.physics.regen_recovered_kwh > 0.1 && (
        <div className="bg-gradient-to-r from-green-50 to-emerald-50 border-l-4 border-green-500 p-3 mb-2 rounded-r">
          <div className="flex items-start">
            <span className="text-2xl mr-3">⛰️</span>
            <div className="flex-1">
              <div className="text-sm font-semibold text-green-800">
                Regenerative Braking Recovery
              </div>
              <div className="text-xs text-green-700 mt-0.5">
                Recovered ~{route.physics.regen_recovered_kwh.toFixed(2)} kWh on downhill segments
                <span className="text-green-600 ml-1">
                  (net elevation: {route.physics.net_elevation_kwh.toFixed(2)} kWh)
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Temperature Derating Badge */}
      {route.temperature && route.temperature.impact_pct > 2 && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border-l-4 border-amber-500 p-3 mb-2 rounded-r">
          <div className="flex items-start">
            <span className="text-2xl mr-3">🌡️</span>
            <div className="flex-1">
              <div className="text-sm font-semibold text-amber-800">
                Temperature Impact
              </div>
              <div className="text-xs text-amber-700 mt-0.5">
                {route.temperature.note}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Trip Economics — The ₹ Hero Section */}
      {route.economics && (
        <div className="bg-gradient-to-r from-emerald-50 via-green-50 to-teal-50 border border-emerald-300 p-4 mb-2 rounded-lg">
          <div className="text-sm font-bold text-emerald-900 mb-3 flex items-center">
            <span className="mr-2">💰</span> Trip Economics
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-white/60 rounded-lg p-2">
              <div className="text-xs text-gray-600">EV Cost</div>
              <div className="text-lg font-bold text-emerald-700">
                ₹{route.economics.estimated_cost_inr}
              </div>
            </div>
            <div className="bg-white/60 rounded-lg p-2">
              <div className="text-xs text-gray-600">Petrol</div>
              <div className="text-lg font-bold text-gray-500 line-through">
                ₹{route.economics.petrol_equivalent_inr}
              </div>
            </div>
            <div className="bg-white/60 rounded-lg p-2">
              <div className="text-xs text-gray-600">You Save</div>
              <div className="text-lg font-bold text-green-600">
                ₹{route.economics.savings_inr}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Carbon Footprint */}
      {route.carbon && route.carbon.co2_saved_kg > 0 && (
        <div className="bg-gradient-to-r from-lime-50 to-green-50 border-l-4 border-lime-500 p-3 rounded-r">
          <div className="flex items-start">
            <span className="text-2xl mr-3">🌱</span>
            <div className="flex-1">
              <div className="text-sm font-semibold text-lime-800">
                Saves ~{route.carbon.co2_saved_kg.toFixed(1)} kg CO₂
              </div>
              <div className="text-xs text-lime-700 mt-0.5">
                ≈ {route.carbon.trees_equivalent} trees/year equivalent
                <span className="text-lime-600 ml-2">
                  (vs {route.carbon.petrol_co2_kg.toFixed(1)} kg for petrol)
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fallback: if no new fields yet, show basic info */}
      {!route.physics && !route.economics && !route.carbon && (
        <div className="text-xs text-gray-500 italic">
          Basic route info (physics/economics data not yet available)
        </div>
      )}
    </div>
  );
};