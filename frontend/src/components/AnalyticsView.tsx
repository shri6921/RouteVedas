import { useEffect, useState } from 'react';
import { API_BASE } from '../api/client';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LabelList } from 'recharts';

interface ModelMetrics {
  model_version?: string;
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

export default function AnalyticsView({ theme = 'dark' }: { theme?: 'dark' | 'light' }) {
  const axisColor = theme === 'light' ? '#334155' : '#cbd5e1';
  const labelColor = theme === 'light' ? '#334155' : '#e2e8f0';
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
    return <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 animate-pulse">Loading ML evaluation metrics...</div>;
  }

  const eData = [
    { name: 'Mean Baseline', mae: metrics.energy_model.baseline_mae_kwh },
    ...(metrics.energy_model.physics_baseline_mae_kwh !== undefined
      ? [{ name: 'Physics (0.165/km)', mae: metrics.energy_model.physics_baseline_mae_kwh }]
      : []),
    { name: 'RandomForest', mae: metrics.energy_model.rf_mae_kwh },
  ];
  const wData = [
    { name: 'Mean Baseline', mae: metrics.wait_time_model.baseline_mae_min },
    { name: 'RandomForest', mae: metrics.wait_time_model.rf_mae_min },
  ];

  return (
    <div className="space-y-6">
      <div className="grid md:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex justify-between items-center gap-2">
            <div>
              <h3 className="font-semibold text-white text-sm">Model 1: EV Trip Energy Consumption (kWh)</h3>
              <p className="text-[11px] text-slate-300">{metrics.energy_model.algorithm}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-500/15 text-emerald-400">
              {metrics.energy_model.improvement_pct}% vs Physics Baseline
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-300">RF MAE:</span> <b className="text-white">{metrics.energy_model.rf_mae_kwh} kWh</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-300">Physics Baseline:</span> <b className="text-amber-300">{metrics.energy_model.physics_baseline_mae_kwh ?? metrics.energy_model.baseline_mae_kwh} kWh</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-300">RMSE:</span> <b className="text-sky-400">{metrics.energy_model.rf_rmse_kwh ?? '—'} kWh</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-300">R² Score (kWh/km rate):</span> <b className="text-emerald-400">{metrics.energy_model.rf_r2 ?? '—'}</b></div>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={eData} margin={{ top: 20, right: 10, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} />
                <YAxis stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} unit=" kWh" />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                <Bar dataKey="mae" name="MAE (kWh)" fill="#38bdf8" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="mae" position="top" formatter={(v: number) => `${v}`} fill={labelColor} fontSize={11} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {metrics.energy_model.feature_importances && (
            <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-200 space-y-1.5">
              <div className="font-semibold text-slate-300">Explainable Feature Drivers (Rate Model):</div>
              {Object.entries(metrics.energy_model.feature_importances).map(([k, v]) => (
                <div key={k} className="space-y-0.5">
                  <div className="flex justify-between">
                    <span>{k}</span>
                    <span className="text-sky-400 font-medium">{(v * 100).toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-950 overflow-hidden">
                    <div className="h-full bg-sky-400 rounded-full" style={{ width: `${Math.min(100, v * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex justify-between items-center gap-2">
            <div>
              <h3 className="font-semibold text-white text-sm">Model 2: Charging Wait Time</h3>
              <p className="text-[11px] text-slate-300">{metrics.wait_time_model.algorithm}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-500/15 text-emerald-400">
              {metrics.wait_time_model.improvement_pct}% Better vs Baseline
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-300">RF MAE:</span> <b className="text-white">{metrics.wait_time_model.rf_mae_min} min</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-300">Baseline MAE:</span> <b className="text-slate-200">{metrics.wait_time_model.baseline_mae_min} min</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-300">RMSE:</span> <b className="text-amber-300">{metrics.wait_time_model.rf_rmse_min ?? '—'} min</b></div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800"><span className="text-slate-300">R² Score (Wait):</span> <b className="text-emerald-400">{metrics.wait_time_model.rf_r2 ?? '—'}</b></div>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={wData} margin={{ top: 20, right: 10, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} />
                <YAxis stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} unit="m" />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                <Bar dataKey="mae" name="MAE (min)" fill="#f59e0b" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="mae" position="top" formatter={(v: number) => `${v}m`} fill={labelColor} fontSize={11} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {metrics.wait_time_model.feature_importances && (
            <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-200 space-y-1.5">
              <div className="font-semibold text-slate-300">Explainable Feature Drivers (Wait Model):</div>
              {Object.entries(metrics.wait_time_model.feature_importances).map(([k, v]) => (
                <div key={k} className="space-y-0.5">
                  <div className="flex justify-between">
                    <span>{k}</span>
                    <span className="text-amber-300 font-medium">{(v * 100).toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-950 overflow-hidden">
                    <div className="h-full bg-amber-400 rounded-full" style={{ width: `${Math.min(100, v * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-slate-300">
        Note: Both models are trained on reproducible synthetic physics/telemetry datasets ({metrics.energy_model.train_samples} train / {metrics.energy_model.test_samples} test samples). Real trip logs from <code className="text-emerald-400">/api/trip-feedback</code> support future real-world calibration.
      </p>
    </div>
  );
}
