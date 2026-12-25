import React from 'react';
import { RouteOption } from '../types/route';

interface RouteCardEnhancedProps {
  route: RouteOption;
  selected?: boolean;
  onSelect?: (id: string) => void;
}

export const RouteCardEnhanced: React.FC<RouteCardEnhancedProps> = ({
  route,
  selected = false,
  onSelect,
}) => (
  <button
    type="button"
    onClick={() => onSelect?.(route.id)}
    className={`w-full rounded-2xl border p-5 text-left transition-all duration-200 ${
      selected
        ? 'border-emerald-600 bg-white shadow-md ring-2 ring-emerald-500/20 dark:border-emerald-500 dark:bg-slate-900'
        : 'border-slate-200 bg-white shadow-sm hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-slate-700'
    }`}
  >
    {/* Header */}
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          Route Analysis
        </p>
        <h3 className="mt-1 text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          {route.name}
        </h3>
      </div>
      {route.is_recommended && (
        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25">
          Recommended
        </span>
      )}
    </div>

    {/* Primary KPIs — Neutral & High Contrast */}
    <div className="mb-4 grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50 py-3 text-center dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800/60">
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Distance
        </div>
        <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
          {route.distance_km.toFixed(0)} km
        </div>
      </div>
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Energy
        </div>
        <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
          {route.predicted_energy_kwh.toFixed(1)} kWh
        </div>
      </div>
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Time
        </div>
        <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
          {route.total_time_min.toFixed(0)} min
        </div>
      </div>
    </div>

    {/* Clean Spec Rows */}
    <div className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
      {route.physics && (
        <div className="flex items-center justify-between py-2.5">
          <span className="text-slate-500 dark:text-slate-400">Regen recovered</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {route.physics.regen_recovered_kwh.toFixed(2)} kWh
          </span>
        </div>
      )}
      {route.temperature && (
        <div className="flex items-center justify-between gap-4 py-2.5">
          <span className="shrink-0 text-slate-500 dark:text-slate-400">Weather impact</span>
          <span className="text-right font-medium text-slate-800 dark:text-slate-200">
            {route.temperature.note}
          </span>
        </div>
      )}
      {route.carbon && (
        <div className="flex items-center justify-between py-2.5">
          <span className="text-slate-500 dark:text-slate-400">CO₂ saved</span>
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            {route.carbon.co2_saved_kg.toFixed(1)} kg
          </span>
        </div>
      )}
    </div>

    {/* Trip Cost Summary Strip */}
    {route.economics && (
      <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-800 dark:bg-slate-800/50">
        <div>
          <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            EV Cost
          </div>
          <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
            ₹{route.economics.estimated_cost_inr}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Petrol
          </div>
          <div className="mt-0.5 text-sm font-semibold text-slate-500 line-through dark:text-slate-400">
            ₹{route.economics.petrol_equivalent_inr}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            Saved
          </div>
          <div className="mt-0.5 text-sm font-bold text-emerald-700 dark:text-emerald-400">
            ₹{route.economics.savings_inr}
          </div>
        </div>
      </div>
    )}
  </button>
);