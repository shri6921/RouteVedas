import { useEffect, useState } from 'react';
import { API_BASE, fetchRealValidation, RealValidationData } from '../api/client';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LabelList } from 'recharts';
import { RefreshCw, ShieldCheck, FlaskConical } from 'lucide-react';

interface BaselineInfo {
  name: string;
  formula: string;
  mae_kwh: number;
}

interface AblationRow {
  model: string;
  features_removed: string;
  mae_kwh: number;
  rmse_kwh: number;
  r2_rate: number;
  delta_mae_kwh: number;
}

interface ModelMetrics {
  model_version?: string;
  validation_note?: string;
  baseline_explanation?: string;
  energy_model: {
    algorithm: string;
    train_samples: number;
    test_samples: number;
    rf_mae_kwh: number;
    rf_rmse_kwh?: number;
    rf_r2?: number;
    baseline_mae_kwh: number;
    physics_baseline_mae_kwh?: number;
    full_physics_baseline_mae_kwh?: number;
    baselines?: {
      mean: BaselineInfo;
      simple_physics: BaselineInfo;
      full_physics: BaselineInfo;
    };
    improvement_pct: number;
    feature_importances?: Record<string, number>;
    generalization?: {
      split_description: string;
      regime_train_samples: number;
      regime_test_samples: number;
      random_split_mae_kwh: number;
      regime_split_mae_kwh: number;
      regime_split_rmse_kwh: number;
      regime_split_r2: number;
      regime_full_physics_mae_kwh: number;
    };
    noise_robustness?: {
      noise_level: string;
      clean_mae_kwh: number;
      noisy_mae_kwh: number;
      delta_mae_kwh: number;
      degradation_pct: number;
    };
    ablation?: AblationRow[];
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
    noise_robustness?: {
      noise_level: string;
      clean_mae_min: number;
      noisy_mae_min: number;
      delta_mae_min: number;
      degradation_pct: number;
    };
    feature_importances?: Record<string, number>;
  };
}

interface CalibrationResult {
  label: string;
  disclaimer: string;
  n_feedback_rows: number;
  calibration_rows: number;
  holdout_rows: number;
  simulated_bias_pct: number;
  learned_multiplier: number;
  uncalibrated_mae_kwh: number;
  calibrated_mae_kwh: number;
  mae_reduction_kwh: number;
  sample_rows: {
    distance_km: number;
    predicted_kwh: number;
    simulated_actual_kwh: number;
    calibrated_kwh: number;
  }[];
}

export default function AnalyticsView({ theme = 'dark' }: { theme?: 'dark' | 'light' }) {
  const axisColor = theme === 'light' ? '#334155' : '#cbd5e1';
  const labelColor = theme === 'light' ? '#334155' : '#e2e8f0';
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [error, setError] = useState('');
  const [calResult, setCalResult] = useState<CalibrationResult | null>(null);
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState('');
  const [realVal, setRealVal] = useState<RealValidationData | null>(null);

  useEffect(() => {
    fetchRealValidation().then(setRealVal);
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/ml/evaluation`)
      .then((r) => (r.ok ? r : fetch(`${API_BASE}/model-metrics`)))
      .then((r) => {
        if (!r.ok) throw new Error('Failed to load model metrics');
        return r.json();
      })
      .then(setMetrics)
      .catch((e) => setError(e.message));
  }, []);

  const runCalibrationDemo = async () => {
    setCalLoading(true);
    setCalError('');
    try {
      const res = await fetch(`${API_BASE}/ml/simulate-calibration`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ n_samples: 25, real_world_bias_pct: 0.08 }),
      });
      if (!res.ok) throw new Error('Calibration demo endpoint unavailable');
      setCalResult(await res.json());
    } catch (e) {
      setCalError(e instanceof Error ? e.message : 'Failed to run simulated calibration');
    } finally {
      setCalLoading(false);
    }
  };

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm">
        {error} — make sure the backend server is running.
      </div>
    );
  }
  if (!metrics) {
    return (
      <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 animate-pulse">
        Loading ML evaluation metrics...
      </div>
    );
  }

  const em = metrics.energy_model;
  const wm = metrics.wait_time_model;

  const eData = [
    { name: 'Mean', mae: em.baseline_mae_kwh },
    ...(em.physics_baseline_mae_kwh !== undefined
      ? [{ name: 'Simple Physics', mae: em.physics_baseline_mae_kwh }]
      : []),
    ...(em.full_physics_baseline_mae_kwh !== undefined
      ? [{ name: 'Oracle Physics', mae: em.full_physics_baseline_mae_kwh }]
      : []),
    { name: 'RandomForest', mae: em.rf_mae_kwh },
  ];
  const wData = [
    { name: 'Mean Baseline', mae: wm.baseline_mae_min },
    { name: 'RandomForest', mae: wm.rf_mae_min },
  ];

  return (
    <div className="space-y-6">
      {/* Transparent Validation Banner */}
      <div className="p-4 rounded-xl bg-slate-900 border border-emerald-500/30 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs">
          <div className="font-semibold text-white">Model Evaluation Transparency</div>
          <p className="text-slate-300">
            {metrics.validation_note ||
              'Pipeline validation on synthetic physics-informed dataset; real-world accuracy requires OCPP/BMS data via feedback loop.'}
          </p>
        </div>
      </div>

      {/* Main Model Cards */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex justify-between items-start gap-2">
            <div>
              <h3 className="font-semibold text-white text-sm">Model 1: EV Trip Energy Consumption (kWh)</h3>
              <p className="text-[11px] text-slate-300">{em.algorithm}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Synthetic Validation
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
              <span className="text-slate-300">RF MAE:</span> <b className="text-white">{em.rf_mae_kwh} kWh</b>
            </div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
              <span className="text-slate-300" title="Synthetic dataset was generated from physics equations, so this oracle formula has an unfair upper-bound advantage on synthetic data.">Oracle Physics MAE:</span>{' '}
              <b className="text-amber-300">{em.full_physics_baseline_mae_kwh ?? em.physics_baseline_mae_kwh ?? '—'} kWh</b>
            </div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
              <span className="text-slate-300">RMSE:</span> <b className="text-sky-400">{em.rf_rmse_kwh ?? '—'} kWh</b>
            </div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
              <span className="text-slate-300">R² (kWh/km rate):</span> <b className="text-emerald-400">{em.rf_r2 ?? '—'}</b>
            </div>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={eData} margin={{ top: 20, right: 10, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" stroke={axisColor} tick={{ fill: axisColor }} fontSize={10} />
                <YAxis stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} unit=" kWh" />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                <Bar dataKey="mae" name="MAE (kWh)" fill="#38bdf8" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="mae" position="top" formatter={(v: number) => `${v}`} fill={labelColor} fontSize={11} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {em.feature_importances && (
            <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-200 space-y-1.5">
              <div className="font-semibold text-slate-300">Explainable Feature Drivers (Rate Model):</div>
              {Object.entries(em.feature_importances).map(([k, v]) => (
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
          <div className="flex justify-between items-start gap-2">
            <div>
              <h3 className="font-semibold text-white text-sm">Model 2: Charging Wait Time</h3>
              <p className="text-[11px] text-slate-300">{wm.algorithm}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Synthetic Validation
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
              <span className="text-slate-300">RF MAE:</span> <b className="text-white">{wm.rf_mae_min} min</b>
            </div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
              <span className="text-slate-300">Mean Baseline:</span> <b className="text-slate-200">{wm.baseline_mae_min} min</b>
            </div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
              <span className="text-slate-300">RMSE:</span> <b className="text-amber-300">{wm.rf_rmse_min ?? '—'} min</b>
            </div>
            <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
              <span className="text-slate-300">R² (Wait):</span> <b className="text-emerald-400">{wm.rf_r2 ?? '—'}</b>
            </div>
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
          {wm.feature_importances && (
            <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-200 space-y-1.5">
              <div className="font-semibold text-slate-300">Explainable Feature Drivers (Wait Model):</div>
              {Object.entries(wm.feature_importances).map(([k, v]) => (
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

      {/* Three Baselines & Formulas */}
      {em.baselines && (
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
          <h3 className="font-semibold text-white text-sm">Three Energy Baselines & Exact Formulas</h3>
          <div className="grid md:grid-cols-3 gap-3 text-xs">
            {[em.baselines.mean, em.baselines.simple_physics, em.baselines.full_physics].map((b) => (
              <div key={(b.name === 'Full Physics-Inspired Baseline' ? 'Oracle Physics (Synthetic Generator Upper Bound)' : b.name)} className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-semibold text-slate-200">{(b.name === 'Full Physics-Inspired Baseline' ? 'Oracle Physics (Synthetic Generator Upper Bound)' : b.name)}</div>
                <div className="text-lg font-bold text-sky-400">{b.mae_kwh} kWh MAE</div>
                <div className="text-[10px] font-mono text-slate-400 break-words">{b.formula}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            <b>Why Oracle Physics scores lower on synthetic data:</b> The synthetic dataset was generated from physics equations, so the oracle formula has an unfair upper-bound advantage here. RandomForest learns non-linear interactions <i>without knowing the generator equations</i> — its real-world advantage emerges once calibrated with real BMS/OCPP trip feedback.
          </p>
        </div>
      )}

      {/* Generalization & Noise Robustness */}
      <div className="grid md:grid-cols-2 gap-6">
        {em.generalization && (
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs">
            <h3 className="font-semibold text-white text-sm">Generalization: Held-Out Regime Split</h3>
            <p className="text-[11px] text-slate-400">{em.generalization.split_description}</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <span className="text-slate-400">Random Split MAE:</span>{' '}
                <b className="text-white">{em.generalization.random_split_mae_kwh} kWh</b>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <span className="text-slate-400">Regime Shift MAE:</span>{' '}
                <b className="text-amber-300">{em.generalization.regime_split_mae_kwh} kWh</b>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <span className="text-slate-400">Regime R²:</span>{' '}
                <b className="text-emerald-400">{em.generalization.regime_split_r2}</b>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <span className="text-slate-400">Oracle Physics MAE:</span>{' '}
                <b className="text-sky-300">{em.generalization.regime_full_physics_mae_kwh} kWh</b>
              </div>
            </div>
            <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2">
              Extrapolation to unseen elevation/traffic regimes degrades (low R²) — this is precisely why production RouteVedas uses the <code className="text-amber-300">/api/trip-feedback</code> recalibration loop.
            </p>
          </div>
        )}

        {em.noise_robustness && (
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs">
            <h3 className="font-semibold text-white text-sm">Robustness: +5% Gaussian Noise Test</h3>
            <p className="text-[11px] text-slate-400">{em.noise_robustness.noise_level}</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <span className="text-slate-400">Clean MAE:</span>{' '}
                <b className="text-white">{em.noise_robustness.clean_mae_kwh} kWh</b>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <span className="text-slate-400">Noisy MAE:</span>{' '}
                <b className="text-amber-300">{em.noise_robustness.noisy_mae_kwh} kWh</b>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <span className="text-slate-400">Δ MAE:</span>{' '}
                <b className="text-rose-300">+{em.noise_robustness.delta_mae_kwh} kWh</b>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <span className="text-slate-400">Degradation:</span>{' '}
                <b className="text-rose-300">{em.noise_robustness.degradation_pct}%</b>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Feature Ablation Table */}
      {em.ablation && em.ablation.length > 0 && (
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
          <h3 className="font-semibold text-white text-sm">Feature Ablation Study (Energy Model)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3">Configuration</th>
                  <th className="py-2 pr-3">Removed Feature</th>
                  <th className="py-2 pr-3">MAE (kWh)</th>
                  <th className="py-2 pr-3">RMSE (kWh)</th>
                  <th className="py-2 pr-3">R² (Rate)</th>
                  <th className="py-2">Δ MAE vs Full</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {em.ablation.map((row) => (
                  <tr key={row.model} className="text-slate-200">
                    <td className="py-2 pr-3 font-medium text-white">{row.model}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">{row.features_removed}</td>
                    <td className="py-2 pr-3">{row.mae_kwh}</td>
                    <td className="py-2 pr-3">{row.rmse_kwh}</td>
                    <td className="py-2 pr-3">{row.r2_rate}</td>
                    <td className={`py-2 font-semibold ${row.delta_mae_kwh > 0 ? 'text-rose-300' : 'text-emerald-400'}`}>
                      {row.delta_mae_kwh > 0 ? `+${row.delta_mae_kwh}` : row.delta_mae_kwh} kWh
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Closed-Loop Real Data Calibration Demo */}
      <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white text-sm flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-emerald-400" />
              How Real Feedback Recalibrates the Model
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Simulated calibration demo / production path — demonstrates residual correction using logged <code className="text-emerald-400">/api/trip-feedback</code> rows.
            </p>
          </div>
          <button
            type="button"
            onClick={runCalibrationDemo}
            disabled={calLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs hover:bg-emerald-400 transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${calLoading ? 'animate-spin' : ''}`} />
            {calLoading ? 'Simulating...' : 'Run Calibration Demo (25 trips)'}
          </button>
        </div>

        {calError && <div className="text-xs text-rose-300">{calError}</div>}
        {calResult && (
          <div className="space-y-3 text-xs">
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px]">
              <b>{calResult.label}:</b> {calResult.disclaimer}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <div className="text-[10px] text-slate-400">Uncalibrated MAE</div>
                <div className="font-bold text-rose-300">{calResult.uncalibrated_mae_kwh} kWh</div>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <div className="text-[10px] text-slate-400">Calibrated MAE</div>
                <div className="font-bold text-emerald-400">{calResult.calibrated_mae_kwh} kWh</div>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <div className="text-[10px] text-slate-400">Learned Multiplier</div>
                <div className="font-bold text-sky-300">{calResult.learned_multiplier}x</div>
              </div>
              <div className="p-2.5 rounded bg-slate-950 border border-slate-800">
                <div className="text-[10px] text-slate-400">Holdout Reduction</div>
                <div className="font-bold text-emerald-400">{calResult.mae_reduction_kwh} kWh</div>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-400">
        Trained on reproducible synthetic physics/telemetry datasets ({em.train_samples} train / {em.test_samples} test samples). Real trip logs from{' '}
        <code className="text-emerald-400">/api/trip-feedback</code> power future OCPP/BMS recalibration.
      </p>

      {/* Real-data check (VED, Nissan Leaf EVs) — hidden when unavailable */}
      {realVal?.available && (
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-white text-sm">
              Real-data check (VED, Nissan Leaf EVs)
            </h3>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-950 border border-slate-700 text-slate-300">
              {realVal.trip_count ?? 0} trips · {realVal.vehicle_count ?? 0} vehicles
            </span>
          </div>

          {realVal.low_sample_warning && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
              Low sample warning: fewer than 20 valid trips remained after filtering.
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Uncalibrated MAE</div>
              <div className="font-bold text-white mt-0.5">
                {realVal.uncalibrated?.mae_kwh != null ? `${realVal.uncalibrated.mae_kwh} kWh` : '—'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Uncalibrated MAPE</div>
              <div className="font-bold text-white mt-0.5">
                {realVal.uncalibrated?.mape_pct != null ? `${realVal.uncalibrated.mape_pct}%` : '—'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Calibrated MAE</div>
              <div className="font-bold text-emerald-400 mt-0.5">
                {realVal.calibrated?.mae_kwh != null ? `${realVal.calibrated.mae_kwh} kWh` : '—'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Calibrated MAPE</div>
              <div className="font-bold text-emerald-400 mt-0.5">
                {realVal.calibrated?.mape_pct != null ? `${realVal.calibrated.mape_pct}%` : '—'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-400">Baseline MAE (0.165 kWh/km)</div>
              <div className="font-bold text-sky-300 mt-0.5">
                {realVal.baseline?.mae_kwh != null ? `${realVal.baseline.mae_kwh} kWh` : '—'}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Validated on real data from 3 Nissan Leaf EVs (Michigan, 2017-18). Not a claim of accuracy for Indian vehicles.
          </p>
        </div>
      )}
    </div>
  );
}
