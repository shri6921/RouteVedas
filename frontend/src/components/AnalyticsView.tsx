import { useEffect, useState } from 'react';
import { API_BASE } from '../api/client';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

interface ModelMetrics {
  energy_model: {
    algorithm: string;
    train_samples: number;
    test_samples: number;
    rf_mae_kwh: number;
    rf_rmse_kwh?: number;
    rf_r2?: number;
    baseline_mae_kwh: number;
    physics_baseline_mae_kwh?: number;
    improvement_pct: number;
    feature_importances?: Record<string, number>;
  };
  wait_time_model: {
    algorithm: string;
    train_samples: number;
    test_samples: number;
    rf_mae_min: number;
    rf_rmse_min?: number;
    rf_r2?: number;
    baseline_mae_min: number;
    improvement_pct: number;
    feature_importances?: Record<string, number>;
  };
}

export default function AnalyticsView() {
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${API_BASE}/model-metrics`)
      .then((r) => {
        if (!r.ok) throw new Error('Failed to load model metrics');
        return r.json();
      })
      .then(setMetrics)
      .catch((e) => setError(e.message));
  }, []);

  if (error) {
    return <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm">{error}</div>;
  }
  if (!metrics) {
    return <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-400">Loading ML evaluation metrics...</div>;
  }

  const eData = [
    { name: 'Baseline (Mean)', mae: metrics.energy_model.baseline_mae_kwh },
    ...(metrics.energy_model.physics_baseline_mae_kwh !== undefined ? [{ name: 'Distance-only (d/6)', mae: metrics.energy_model.physics_baseline_mae_kwh }] : []),
    { name: 'RandomForest', mae: metrics.energy_model.rf_mae_kwh },
  ];
  const wData = [
    { name: 'Baseline (Mean)', mae: metrics.wait_time_model.baseline_mae_min },
    { name: 'RandomForest', mae: metrics.wait_time_model.rf_mae_min },
  ];

  return (
    <div className="space-y-6">
      <div className="grid md:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-white text-sm">Model 1: EV Energy Consumption</h3>
            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/15 text-emerald-400">
              {metrics.energy_model.improvement_pct}% Better vs Baseline
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-400">RF MAE:</span> <b className="text-white">{metrics.energy_model.rf_mae_kwh} kWh</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-400">Baseline MAE:</span> <b className="text-slate-300">{metrics.energy_model.baseline_mae_kwh} kWh</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-400">RMSE:</span> <b className="text-sky-400">{metrics.energy_model.rf_rmse_kwh ?? '—'} kWh</b></div>
            {metrics.energy_model.physics_baseline_mae_kwh !== undefined && (<div className="p-2.5 rounded bg-slate-950 border border-slate-800 col-span-2"><span className="text-slate-400">Distance-only baseline MAE:</span> <b className="text-amber-300">{metrics.energy_model.physics_baseline_mae_kwh} kWh</b> <span className="text-slate-500">(models trained on synthetic data; not a real-trip accuracy claim)</span></div>)}
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-400">R² Score:</span> <b className="text-emerald-400">{metrics.energy_model.rf_r2 ?? '—'}</b></div>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={eData}>
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit=" kWh" />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                <Bar dataKey="mae" name="MAE (kWh)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {metrics.energy_model.feature_importances && (
            <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-300 space-y-1">
              <div className="font-semibold text-slate-400">Top Feature Drivers:</div>
              {Object.entries(metrics.energy_model.feature_importances).map(([k, v]) => (
                <div key={k} className="flex justify-between"><span>{k}</span><span className="text-sky-400 font-medium">{(v * 100).toFixed(1)}%</span></div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-white text-sm">Model 2: Charging Wait Time</h3>
            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/15 text-emerald-400">
              {metrics.wait_time_model.improvement_pct}% Better vs Baseline
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-400">RF MAE:</span> <b className="text-white">{metrics.wait_time_model.rf_mae_min} min</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-400">Baseline MAE:</span> <b className="text-slate-300">{metrics.wait_time_model.baseline_mae_min} min</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-400">RMSE:</span> <b className="text-amber-300">{metrics.wait_time_model.rf_rmse_min ?? '—'} min</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-400">R² Score:</span> <b className="text-emerald-400">{metrics.wait_time_model.rf_r2 ?? '—'}</b></div>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={wData}>
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit="m" />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                <Bar dataKey="mae" name="MAE (min)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {metrics.wait_time_model.feature_importances && (
            <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-300 space-y-1">
              <div className="font-semibold text-slate-400">Top Feature Drivers:</div>
              {Object.entries(metrics.wait_time_model.feature_importances).map(([k, v]) => (
                <div key={k} className="flex justify-between"><span>{k}</span><span className="text-amber-300 font-medium">{(v * 100).toFixed(1)}%</span></div>
              ))}
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-slate-400">
        Note: Both models are trained on reproducible synthetic datasets (800 train / 200 test samples). Synthetic-data performance does not prove real-world accuracy.
      </p>
    </div>
  );
}
