import csv
import json
from pathlib import Path
from typing import Dict, Any, List
import joblib
import numpy as np
import pandas as pd
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

from app.ml.data_generator import (
    SIMPLE_PHYSICS_RATE_KWH_PER_KM,
    compute_full_physics_kwh,
    compute_simple_physics_kwh,
    generate_energy_dataset,
    generate_wait_time_dataset,
)

MODEL_VERSION = "v15"

ENERGY_FEATURES = [
    "avg_speed_kmh",
    "traffic_density",
    "elevation_per_km",
    "temperature_c",
    "cabin_ac_load",
]
WAIT_FEATURES = [
    "available_ports",
    "avg_charging_duration_min",
    "historical_demand",
    "hour_of_day",
    "nearby_traffic_density",
    "station_power_kw",
]

SIMPLE_PHYSICS_FORMULA = f"E = distance_km * {SIMPLE_PHYSICS_RATE_KWH_PER_KM} kWh/km"
FULL_PHYSICS_FORMULA = (
    "E = distance_km * clip(0.160 + 0.00055*max(v-60,0) + 0.038*traffic "
    "+ 0.0042*elev_per_km + 0.0012*|T-22| + 0.014*ac, 0.11, 0.38)"
)


class EVRouteMLService:
    """
    Trains, evaluates, and serves two Scikit-learn RandomForestRegressor models:
    1. EV Energy Consumption Rate (kWh/km) -> scaled by distance & vehicle efficiency
    2. Charging Station Waiting Time (min) -> using ports, demand, hour, traffic & power

    Includes transparent evaluation against three baselines, regime-shift generalization,
    +5% Gaussian noise robustness, feature ablation, tree-level uncertainty, and a
    simulated closed-loop feedback calibration demo.
    """

    def __init__(self) -> None:
        self.energy_model = RandomForestRegressor(n_estimators=80, max_depth=12, random_state=42)
        self.wait_model = RandomForestRegressor(n_estimators=80, max_depth=12, random_state=42)
        self.metrics: Dict[str, Any] = {}
        self._load_or_train()

    def _save_dir(self) -> Path:
        return Path(__file__).parent / "saved"

    def _load_or_train(self) -> None:
        save_dir = self._save_dir()
        e_path = save_dir / "energy_model.joblib"
        w_path = save_dir / "wait_model.joblib"
        m_path = save_dir / "metrics.json"
        if e_path.exists() and w_path.exists() and m_path.exists():
            try:
                loaded_metrics = json.loads(m_path.read_text(encoding="utf-8"))
                if loaded_metrics.get("model_version") == MODEL_VERSION:
                    self.energy_model = joblib.load(e_path)
                    self.wait_model = joblib.load(w_path)
                    self.metrics = loaded_metrics
                    return
            except Exception:
                pass
        self._train_and_evaluate()

    def _write_csv_artifacts(self, save_dir: Path, ablation_rows: List[Dict[str, Any]], summary_rows: List[Dict[str, Any]]) -> None:
        ablation_path = save_dir / "ablation_results.csv"
        with ablation_path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=["model", "features_removed", "mae_kwh", "rmse_kwh", "r2_rate", "delta_mae_kwh"])
            writer.writeheader()
            writer.writerows(ablation_rows)

        summary_path = save_dir / "evaluation_summary.csv"
        with summary_path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=["model", "metric", "value", "notes"])
            writer.writeheader()
            writer.writerows(summary_rows)

    def _train_and_evaluate(self) -> None:
        save_dir = self._save_dir()
        save_dir.mkdir(parents=True, exist_ok=True)

        # --- Model 1: Energy Consumption Rate (kWh/km) ---
        e_df = generate_energy_dataset(n_samples=1200, seed=42)
        X_e, y_e_rate = e_df[ENERGY_FEATURES], e_df["energy_rate_kwh_per_km"]
        idx_train, idx_test = train_test_split(e_df.index, test_size=0.2, random_state=42)

        X_e_train, y_e_train = X_e.loc[idx_train], y_e_rate.loc[idx_train]
        X_e_test, y_e_test = X_e.loc[idx_test], y_e_rate.loc[idx_test]
        dist_test = e_df.loc[idx_test, "distance_km"]
        y_kwh_test = e_df.loc[idx_test, "energy_kwh"]

        self.energy_model.fit(X_e_train, y_e_train)
        joblib.dump(self.energy_model, save_dir / "energy_model.joblib")

        pred_rate = self.energy_model.predict(X_e_test)
        pred_kwh = pred_rate * dist_test

        # Three clearly defined baselines
        mean_kwh_baseline = np.full(len(y_kwh_test), float(e_df.loc[idx_train, "energy_kwh"].mean()))
        simple_physics_kwh = compute_simple_physics_kwh(dist_test)
        full_physics_kwh = compute_full_physics_kwh(e_df.loc[idx_test])

        e_rf_mae = float(mean_absolute_error(y_kwh_test, pred_kwh))
        e_rf_rmse = float(np.sqrt(mean_squared_error(y_kwh_test, pred_kwh)))
        e_rf_r2 = float(r2_score(y_e_test, pred_rate))
        e_mean_mae = float(mean_absolute_error(y_kwh_test, mean_kwh_baseline))
        e_simple_phys_mae = float(mean_absolute_error(y_kwh_test, simple_physics_kwh))
        e_full_phys_mae = float(mean_absolute_error(y_kwh_test, full_physics_kwh))

        # --- Generalization: Held-out regime split (high elevation OR heavy traffic) ---
        regime_test_mask = (e_df["elevation_per_km"] >= 10.0) | (e_df["traffic_density"] >= 0.78)
        regime_train_df = e_df.loc[~regime_test_mask]
        regime_test_df = e_df.loc[regime_test_mask]
        if len(regime_test_df) >= 30 and len(regime_train_df) >= 100:
            rf_regime = RandomForestRegressor(n_estimators=80, max_depth=12, random_state=42)
            rf_regime.fit(regime_train_df[ENERGY_FEATURES], regime_train_df["energy_rate_kwh_per_km"])
            reg_pred_rate = rf_regime.predict(regime_test_df[ENERGY_FEATURES])
            reg_pred_kwh = reg_pred_rate * regime_test_df["distance_km"]
            regime_mae = float(mean_absolute_error(regime_test_df["energy_kwh"], reg_pred_kwh))
            regime_rmse = float(np.sqrt(mean_squared_error(regime_test_df["energy_kwh"], reg_pred_kwh)))
            regime_r2 = float(r2_score(regime_test_df["energy_rate_kwh_per_km"], reg_pred_rate))
            regime_phys_mae = float(mean_absolute_error(regime_test_df["energy_kwh"], compute_full_physics_kwh(regime_test_df)))
        else:
            regime_mae = e_rf_mae
            regime_rmse = e_rf_rmse
            regime_r2 = e_rf_r2
            regime_phys_mae = e_full_phys_mae

        # --- Robustness: +5% Gaussian sensor/telemetry noise test ---
        rng = np.random.default_rng(2026)
        X_e_noisy = X_e_test.copy()
        for col in ["avg_speed_kmh", "traffic_density", "elevation_per_km", "temperature_c"]:
            std_col = float(X_e_test[col].std()) or 1.0
            X_e_noisy[col] = X_e_noisy[col] + rng.normal(0.0, 0.05 * std_col, len(X_e_noisy))
        X_e_noisy["traffic_density"] = np.clip(X_e_noisy["traffic_density"], 0.0, 1.0)
        X_e_noisy["elevation_per_km"] = np.clip(X_e_noisy["elevation_per_km"], 0.0, 25.0)
        noisy_pred_kwh = self.energy_model.predict(X_e_noisy) * dist_test
        noisy_mae = float(mean_absolute_error(y_kwh_test, noisy_pred_kwh))
        noise_delta = noisy_mae - e_rf_mae
        noise_degradation_pct = (noise_delta / max(e_rf_mae, 1e-6)) * 100.0

        # --- Feature Ablation Table ---
        ablation_configs = [
            ("Full RF Model", "None", ENERGY_FEATURES),
            ("RF w/o Elevation", "elevation_per_km", [f for f in ENERGY_FEATURES if f != "elevation_per_km"]),
            ("RF w/o Traffic", "traffic_density", [f for f in ENERGY_FEATURES if f != "traffic_density"]),
            ("RF w/o AC Load", "cabin_ac_load", [f for f in ENERGY_FEATURES if f != "cabin_ac_load"]),
        ]
        ablation_rows: List[Dict[str, Any]] = []
        for label, removed, cols in ablation_configs:
            rf_ab = RandomForestRegressor(n_estimators=60, max_depth=12, random_state=42)
            rf_ab.fit(X_e_train[cols], y_e_train)
            ab_rate = rf_ab.predict(X_e_test[cols])
            ab_kwh = ab_rate * dist_test
            ab_mae = float(mean_absolute_error(y_kwh_test, ab_kwh))
            ab_rmse = float(np.sqrt(mean_squared_error(y_kwh_test, ab_kwh)))
            ab_r2 = float(r2_score(y_e_test, ab_rate))
            ablation_rows.append(
                {
                    "model": label,
                    "features_removed": removed,
                    "mae_kwh": round(ab_mae, 3),
                    "rmse_kwh": round(ab_rmse, 3),
                    "r2_rate": round(ab_r2, 3),
                    "delta_mae_kwh": round(ab_mae - e_rf_mae, 3),
                }
            )

        # --- Model 2: Charging Wait Time ---
        w_df = generate_wait_time_dataset(n_samples=1200, seed=99)
        X_w, y_w = w_df[WAIT_FEATURES], w_df["wait_time_min"]
        X_w_train, X_w_test, y_w_train, y_w_test = train_test_split(X_w, y_w, test_size=0.2, random_state=42)

        w_baseline = DummyRegressor(strategy="mean").fit(X_w_train, y_w_train)
        self.wait_model.fit(X_w_train, y_w_train)
        joblib.dump(self.wait_model, save_dir / "wait_model.joblib")

        w_preds = self.wait_model.predict(X_w_test)
        w_rf_mae = float(mean_absolute_error(y_w_test, w_preds))
        w_rf_rmse = float(np.sqrt(mean_squared_error(y_w_test, w_preds)))
        w_rf_r2 = float(r2_score(y_w_test, w_preds))
        w_base_mae = float(mean_absolute_error(y_w_test, w_baseline.predict(X_w_test)))

        # Wait model +5% noise robustness
        X_w_noisy = X_w_test.copy()
        for col in ["avg_charging_duration_min", "historical_demand", "nearby_traffic_density"]:
            std_col = float(X_w_test[col].std()) or 1.0
            X_w_noisy[col] = X_w_noisy[col] + rng.normal(0.0, 0.05 * std_col, len(X_w_noisy))
        X_w_noisy["historical_demand"] = np.clip(X_w_noisy["historical_demand"], 0.0, 1.0)
        X_w_noisy["nearby_traffic_density"] = np.clip(X_w_noisy["nearby_traffic_density"], 0.0, 1.0)
        w_noisy_mae = float(mean_absolute_error(y_w_test, self.wait_model.predict(X_w_noisy)))

        self.metrics = {
            "model_version": MODEL_VERSION,
            "validation_note": (
                "Pipeline validation on synthetic physics-informed dataset; "
                "real-world accuracy requires OCPP/BMS data via feedback loop."
            ),
            "baseline_explanation": (
                "RandomForest captures non-linear interactions across elevation, traffic, AC load, "
                "speed, temperature, and realistic noise. When evaluated against the full physics formula "
                "on synthetic data, performance is close because the dataset is physics-informed; real-world "
                "advantage grows once recalibrated on actual BMS/OCPP trip telemetry."
            ),
            "artifacts": {
                "metrics_json": "backend/app/ml/saved/metrics.json",
                "ablation_csv": "backend/app/ml/saved/ablation_results.csv",
                "summary_csv": "backend/app/ml/saved/evaluation_summary.csv",
            },
            "energy_model": {
                "algorithm": "RandomForestRegressor (kWh/km Rate)",
                "train_samples": len(X_e_train),
                "test_samples": len(X_e_test),
                "rf_mae_kwh": round(e_rf_mae, 3),
                "rf_rmse_kwh": round(e_rf_rmse, 3),
                "rf_r2": round(e_rf_r2, 3),
                "baseline_mae_kwh": round(e_mean_mae, 3),
                "physics_baseline_mae_kwh": round(e_simple_phys_mae, 3),
                "full_physics_baseline_mae_kwh": round(e_full_phys_mae, 3),
                "baselines": {
                    "mean": {
                        "name": "Mean Baseline",
                        "formula": "E = mean(training_energy_kwh)",
                        "mae_kwh": round(e_mean_mae, 3),
                    },
                    "simple_physics": {
                        "name": "Distance-Only Physics Baseline",
                        "formula": SIMPLE_PHYSICS_FORMULA,
                        "mae_kwh": round(e_simple_phys_mae, 3),
                    },
                    "full_physics": {
                        "name": "Full Physics-Inspired Baseline",
                        "formula": FULL_PHYSICS_FORMULA,
                        "mae_kwh": round(e_full_phys_mae, 3),
                    },
                },
                "improvement_pct": round((1.0 - e_rf_mae / max(e_simple_phys_mae, 0.01)) * 100.0, 1),
                "feature_importances": {
                    f: round(float(imp), 3)
                    for f, imp in sorted(zip(ENERGY_FEATURES, self.energy_model.feature_importances_), key=lambda x: -x[1])
                },
                "generalization": {
                    "split_description": "Held-out steep elevation (>=10 m/km) or heavy traffic (>=0.78) regime",
                    "regime_train_samples": len(regime_train_df),
                    "regime_test_samples": len(regime_test_df),
                    "random_split_mae_kwh": round(e_rf_mae, 3),
                    "regime_split_mae_kwh": round(regime_mae, 3),
                    "regime_split_rmse_kwh": round(regime_rmse, 3),
                    "regime_split_r2": round(regime_r2, 3),
                    "regime_full_physics_mae_kwh": round(regime_phys_mae, 3),
                },
                "noise_robustness": {
                    "noise_level": "+5% Gaussian sensor/telemetry noise",
                    "clean_mae_kwh": round(e_rf_mae, 3),
                    "noisy_mae_kwh": round(noisy_mae, 3),
                    "delta_mae_kwh": round(noise_delta, 3),
                    "degradation_pct": round(noise_degradation_pct, 1),
                },
                "ablation": ablation_rows,
            },
            "wait_time_model": {
                "algorithm": "RandomForestRegressor (OCPP-Ready Telemetry)",
                "train_samples": len(X_w_train),
                "test_samples": len(X_w_test),
                "rf_mae_min": round(w_rf_mae, 3),
                "rf_rmse_min": round(w_rf_rmse, 3),
                "rf_r2": round(w_rf_r2, 3),
                "baseline_mae_min": round(w_base_mae, 3),
                "improvement_pct": round((1.0 - w_rf_mae / max(w_base_mae, 0.01)) * 100.0, 1),
                "noise_robustness": {
                    "noise_level": "+5% Gaussian demand/traffic noise",
                    "clean_mae_min": round(w_rf_mae, 3),
                    "noisy_mae_min": round(w_noisy_mae, 3),
                    "delta_mae_min": round(w_noisy_mae - w_rf_mae, 3),
                    "degradation_pct": round(((w_noisy_mae - w_rf_mae) / max(w_rf_mae, 1e-6)) * 100.0, 1),
                },
                "feature_importances": {
                    f: round(float(imp), 3)
                    for f, imp in sorted(zip(WAIT_FEATURES, self.wait_model.feature_importances_), key=lambda x: -x[1])
                },
            },
        }

        summary_rows = [
            {"model": "energy_model", "metric": "rf_mae_kwh", "value": round(e_rf_mae, 3), "notes": "Random 80/20 split"},
            {"model": "energy_model", "metric": "mean_baseline_mae_kwh", "value": round(e_mean_mae, 3), "notes": "Mean(train)"},
            {"model": "energy_model", "metric": "simple_physics_mae_kwh", "value": round(e_simple_phys_mae, 3), "notes": SIMPLE_PHYSICS_FORMULA},
            {"model": "energy_model", "metric": "full_physics_mae_kwh", "value": round(e_full_phys_mae, 3), "notes": "Full physics formula"},
            {"model": "energy_model", "metric": "regime_split_mae_kwh", "value": round(regime_mae, 3), "notes": "Held-out steep/heavy traffic"},
            {"model": "energy_model", "metric": "noisy_5pct_mae_kwh", "value": round(noisy_mae, 3), "notes": "+5% Gaussian noise"},
            {"model": "wait_time_model", "metric": "rf_mae_min", "value": round(w_rf_mae, 3), "notes": "Random 80/20 split"},
            {"model": "wait_time_model", "metric": "baseline_mae_min", "value": round(w_base_mae, 3), "notes": "Mean baseline"},
            {"model": "wait_time_model", "metric": "noisy_5pct_mae_min", "value": round(w_noisy_mae, 3), "notes": "+5% Gaussian noise"},
        ]
        (save_dir / "metrics.json").write_text(json.dumps(self.metrics, indent=2), encoding="utf-8")
        self._write_csv_artifacts(save_dir, ablation_rows, summary_rows)

    def predict_energy_with_uncertainty(
        self,
        distance_km: float,
        avg_speed_kmh: float,
        traffic_density: float,
        elevation_gain_m: float,
        temperature_c: float,
        efficiency_km_per_kwh: float = 6.0,
        ac_on: bool = False,
    ) -> Dict[str, float]:
        elev_per_km = min(max(elevation_gain_m / max(distance_km, 1.0), 0.0), 25.0)
        df = pd.DataFrame(
            [
                {
                    "avg_speed_kmh": avg_speed_kmh,
                    "traffic_density": traffic_density,
                    "elevation_per_km": elev_per_km,
                    "temperature_c": temperature_c,
                    "cabin_ac_load": 1 if ac_on else 0,
                }
            ]
        )
        scale_factor = max(distance_km, 0.1) * (6.0 / max(efficiency_km_per_kwh, 1.0))
        tree_preds = np.array([float(t.predict(df.values)[0]) for t in self.energy_model.estimators_]) * scale_factor
        mean_val = float(np.mean(tree_preds))
        std_val = float(np.std(tree_preds))
        p10_val = float(np.percentile(tree_preds, 10))
        p90_val = float(np.percentile(tree_preds, 90))
        return {
            "predicted_kwh": round(max(mean_val, 0.5), 2),
            "std_kwh": round(max(std_val, 0.05), 2),
            "p10_kwh": round(max(p10_val, 0.4), 2),
            "p90_kwh": round(max(p90_val, 0.6), 2),
        }

    def predict_energy_kwh(
        self,
        distance_km: float,
        avg_speed_kmh: float,
        traffic_density: float,
        elevation_gain_m: float,
        temperature_c: float,
        efficiency_km_per_kwh: float = 6.0,
        ac_on: bool = False,
    ) -> float:
        return self.predict_energy_with_uncertainty(
            distance_km, avg_speed_kmh, traffic_density, elevation_gain_m, temperature_c, efficiency_km_per_kwh, ac_on
        )["predicted_kwh"]

    def predict_wait_with_uncertainty(
        self,
        queue_length: int,
        available_ports: int,
        hour_of_day: int,
        historical_demand: float,
        avg_charging_duration_min: float,
        nearby_traffic_density: float = 0.4,
        station_power_kw: float = 60.0,
    ) -> Dict[str, float]:
        df = pd.DataFrame(
            [
                {
                    "available_ports": available_ports,
                    "avg_charging_duration_min": avg_charging_duration_min,
                    "historical_demand": historical_demand,
                    "hour_of_day": hour_of_day,
                    "nearby_traffic_density": nearby_traffic_density,
                    "station_power_kw": station_power_kw,
                }
            ]
        )
        tree_preds = np.array([float(t.predict(df.values)[0]) for t in self.wait_model.estimators_])
        mean_val = float(np.mean(tree_preds))
        std_val = float(np.std(tree_preds))
        p10_val = float(np.percentile(tree_preds, 10))
        p90_val = float(np.percentile(tree_preds, 90))
        if queue_length > 0 and available_ports == 0:
            floor = queue_length * 4.5
            if mean_val < floor:
                shift = floor - mean_val
                mean_val = floor
                p10_val += shift
                p90_val += shift
        return {
            "predicted_wait_min": round(max(mean_val, 0.0), 1),
            "std_min": round(max(std_val, 0.1), 1),
            "p10_min": round(max(p10_val, 0.0), 1),
            "p90_min": round(max(p90_val, 0.0), 1),
        }

    def predict_wait_time_min(
        self,
        queue_length: int,
        available_ports: int,
        hour_of_day: int,
        historical_demand: float,
        avg_charging_duration_min: float,
        nearby_traffic_density: float = 0.4,
        station_power_kw: float = 60.0,
    ) -> float:
        return self.predict_wait_with_uncertainty(
            queue_length,
            available_ports,
            hour_of_day,
            historical_demand,
            avg_charging_duration_min,
            nearby_traffic_density,
            station_power_kw,
        )["predicted_wait_min"]

    def simulate_calibration(self, n_samples: int = 25, real_world_bias_pct: float = 0.08, seed: int = 123) -> Dict[str, Any]:
        """
        Simulated closed-loop calibration demo: generates N synthetic 'real trip' rows
        with systematic vehicle/weather bias (+8% default) and computes residual bias
        correction MAE before vs. after calibration.
        """
        n_samples = max(5, min(int(n_samples), 200))
        sim_df = generate_energy_dataset(n_samples=n_samples, seed=seed)
        rng = np.random.default_rng(seed + 7)
        preds = np.array(
            [
                self.predict_energy_kwh(
                    distance_km=float(r["distance_km"]),
                    avg_speed_kmh=float(r["avg_speed_kmh"]),
                    traffic_density=float(r["traffic_density"]),
                    elevation_gain_m=float(r["elevation_per_km"] * r["distance_km"]),
                    temperature_c=float(r["temperature_c"]),
                    ac_on=bool(r["cabin_ac_load"]),
                )
                for _, r in sim_df.iterrows()
            ]
        )
        # Simulated real-world actuals: systematic vehicle/tyre/wind bias + measurement noise
        actuals = preds * (1.0 + real_world_bias_pct) + rng.normal(0.0, 0.8, n_samples)
        actuals = np.maximum(actuals, 0.5)

        residuals = actuals - preds
        uncalibrated_mae = float(np.mean(np.abs(residuals)))

        # Leave-first-half-to-calibrate, evaluate on second half (honest out-of-sample check)
        split = max(3, n_samples // 2)
        learned_scale = float(np.median(actuals[:split] / np.maximum(preds[:split], 0.5)))
        calibrated_preds = preds[split:] * learned_scale
        calibrated_mae = float(np.mean(np.abs(actuals[split:] - calibrated_preds)))
        holdout_uncalibrated_mae = float(np.mean(np.abs(actuals[split:] - preds[split:])))

        samples = [
            {
                "distance_km": round(float(sim_df.iloc[i]["distance_km"]), 1),
                "predicted_kwh": round(float(preds[i]), 2),
                "simulated_actual_kwh": round(float(actuals[i]), 2),
                "calibrated_kwh": round(float(preds[i] * learned_scale), 2),
            }
            for i in range(min(5, n_samples))
        ]
        return {
            "label": "Simulated calibration demo / production path",
            "disclaimer": (
                "NOT trained on live user telemetry. This demonstrates how /api/trip-feedback "
                "rows recalibrate the RF predictor once OCPP/BMS logs accumulate."
            ),
            "n_feedback_rows": n_samples,
            "calibration_rows": split,
            "holdout_rows": n_samples - split,
            "simulated_bias_pct": round(real_world_bias_pct * 100.0, 1),
            "learned_multiplier": round(learned_scale, 4),
            "uncalibrated_mae_kwh": round(holdout_uncalibrated_mae, 3),
            "calibrated_mae_kwh": round(calibrated_mae, 3),
            "mae_reduction_kwh": round(holdout_uncalibrated_mae - calibrated_mae, 3),
            "overall_uncalibrated_mae_kwh": round(uncalibrated_mae, 3),
            "sample_rows": samples,
        }

    def get_evaluation_metrics(self) -> Dict[str, Any]:
        return self.metrics


ml_service = EVRouteMLService()
