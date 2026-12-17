import json
from pathlib import Path
from typing import Dict, Any
import joblib
import numpy as np
import pandas as pd
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

from app.ml.data_generator import generate_energy_dataset, generate_wait_time_dataset

MODEL_VERSION = "v14"


class EVRouteMLService:
    """
    Trains and evaluates two Scikit-learn RandomForestRegressor models:
    1. EV Energy Consumption Rate (kWh/km) -> scaled by distance & vehicle efficiency
    2. Charging Station Waiting Time (min) -> using ports, demand, hour, traffic & power
    """

    def __init__(self) -> None:
        self.energy_model = RandomForestRegressor(n_estimators=80, max_depth=12, random_state=42)
        self.wait_model = RandomForestRegressor(n_estimators=80, max_depth=12, random_state=42)
        self.metrics: Dict[str, Any] = {}
        self._load_or_train()

    def _load_or_train(self) -> None:
        save_dir = Path(__file__).parent / "saved"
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

    def _train_and_evaluate(self) -> None:
        save_dir = Path(__file__).parent / "saved"
        save_dir.mkdir(parents=True, exist_ok=True)

        # --- Model 1: Energy Consumption Rate (kWh/km) ---
        e_df = generate_energy_dataset(n_samples=1200, seed=42)
        e_features = ["avg_speed_kmh", "traffic_density", "elevation_per_km", "temperature_c", "cabin_ac_load"]
        X_e, y_e_rate = e_df[e_features], e_df["energy_rate_kwh_per_km"]
        idx_train, idx_test = train_test_split(e_df.index, test_size=0.2, random_state=42)

        X_e_train, y_e_train = X_e.loc[idx_train], y_e_rate.loc[idx_train]
        X_e_test, y_e_test = X_e.loc[idx_test], y_e_rate.loc[idx_test]
        dist_test = e_df.loc[idx_test, "distance_km"]
        y_kwh_test = e_df.loc[idx_test, "energy_kwh"]

        self.energy_model.fit(X_e_train, y_e_train)
        joblib.dump(self.energy_model, save_dir / "energy_model.joblib")

        pred_rate = self.energy_model.predict(X_e_test)
        pred_kwh = pred_rate * dist_test

        # Physics / Linear baseline: constant 0.165 kWh/km * distance
        physics_kwh = dist_test * 0.165
        mean_kwh_baseline = np.full(len(y_kwh_test), float(e_df.loc[idx_train, "energy_kwh"].mean()))

        e_rf_mae = float(mean_absolute_error(y_kwh_test, pred_kwh))
        e_rf_rmse = float(np.sqrt(mean_squared_error(y_kwh_test, pred_kwh)))
        e_rf_r2 = float(r2_score(y_e_test, pred_rate))
        e_phys_mae = float(mean_absolute_error(y_kwh_test, physics_kwh))
        e_mean_mae = float(mean_absolute_error(y_kwh_test, mean_kwh_baseline))

        # --- Model 2: Charging Wait Time ---
        w_df = generate_wait_time_dataset(n_samples=1200, seed=99)
        w_features = [
            "available_ports",
            "avg_charging_duration_min",
            "historical_demand",
            "hour_of_day",
            "nearby_traffic_density",
            "station_power_kw",
        ]
        X_w, y_w = w_df[w_features], w_df["wait_time_min"]
        X_w_train, X_w_test, y_w_train, y_w_test = train_test_split(X_w, y_w, test_size=0.2, random_state=42)

        w_baseline = DummyRegressor(strategy="mean").fit(X_w_train, y_w_train)
        self.wait_model.fit(X_w_train, y_w_train)
        joblib.dump(self.wait_model, save_dir / "wait_model.joblib")

        w_preds = self.wait_model.predict(X_w_test)
        w_rf_mae = float(mean_absolute_error(y_w_test, w_preds))
        w_rf_rmse = float(np.sqrt(mean_squared_error(y_w_test, w_preds)))
        w_rf_r2 = float(r2_score(y_w_test, w_preds))
        w_base_mae = float(mean_absolute_error(y_w_test, w_baseline.predict(X_w_test)))

        self.metrics = {
            "model_version": MODEL_VERSION,
            "energy_model": {
                "algorithm": "RandomForestRegressor (kWh/km Rate)",
                "train_samples": len(X_e_train),
                "test_samples": len(X_e_test),
                "rf_mae_kwh": round(e_rf_mae, 3),
                "rf_rmse_kwh": round(e_rf_rmse, 3),
                "rf_r2": round(e_rf_r2, 3),
                "baseline_mae_kwh": round(e_mean_mae, 3),
                "physics_baseline_mae_kwh": round(e_phys_mae, 3),
                "improvement_pct": round((1.0 - e_rf_mae / max(e_phys_mae, 0.01)) * 100.0, 1),
                "feature_importances": {
                    f: round(float(imp), 3)
                    for f, imp in sorted(zip(e_features, self.energy_model.feature_importances_), key=lambda x: -x[1])
                },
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
                "feature_importances": {
                    f: round(float(imp), 3)
                    for f, imp in sorted(zip(w_features, self.wait_model.feature_importances_), key=lambda x: -x[1])
                },
            },
        }
        (save_dir / "metrics.json").write_text(json.dumps(self.metrics, indent=2), encoding="utf-8")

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
        pred_rate = float(self.energy_model.predict(df)[0])
        raw_kwh = pred_rate * max(distance_km, 0.1)
        scaled = raw_kwh * (6.0 / max(efficiency_km_per_kwh, 1.0))
        return round(max(scaled, 0.5), 2)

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
        pred = float(self.wait_model.predict(df)[0])
        if queue_length > 0 and available_ports == 0:
            pred = max(pred, queue_length * 4.5)
        return round(max(pred, 0.0), 1)

    def get_evaluation_metrics(self) -> Dict[str, Any]:
        return self.metrics


ml_service = EVRouteMLService()
