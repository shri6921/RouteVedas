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


class EVRouteMLService:
    """
    Trains and evaluates two Scikit-learn RandomForestRegressor models:
    1. EV Energy Consumption (kWh)
    2. Charging Station Waiting Time (min)
    """

    def __init__(self) -> None:
        self.energy_model = RandomForestRegressor(n_estimators=60, random_state=42)
        self.wait_model = RandomForestRegressor(n_estimators=60, random_state=42)
        self.metrics: Dict[str, Any] = {}
        self._load_or_train()

    def _load_or_train(self) -> None:
        save_dir = Path(__file__).parent / "saved"
        e_path = save_dir / "energy_model.joblib"
        w_path = save_dir / "wait_model.joblib"
        m_path = save_dir / "metrics.json"
        if e_path.exists() and w_path.exists() and m_path.exists():
            try:
                self.energy_model = joblib.load(e_path)
                self.wait_model = joblib.load(w_path)
                self.metrics = json.loads(m_path.read_text(encoding="utf-8"))
                return
            except Exception:
                pass
        self._train_and_evaluate()

    def _train_and_evaluate(self) -> None:
        # --- Model 1: Energy Consumption ---
        e_df = generate_energy_dataset(n_samples=1000, seed=42)
        e_features = ["distance_km", "avg_speed_kmh", "traffic_density", "elevation_gain_m", "temperature_c"]
        X_e, y_e = e_df[e_features], e_df["energy_kwh"]
        X_e_train, X_e_test, y_e_train, y_e_test = train_test_split(X_e, y_e, test_size=0.2, random_state=42)

        e_baseline = DummyRegressor(strategy="mean").fit(X_e_train, y_e_train)
        self.energy_model.fit(X_e_train, y_e_train)
        save_dir = Path(__file__).parent / "saved"
        save_dir.mkdir(parents=True, exist_ok=True)
        joblib.dump(self.energy_model, save_dir / "energy_model.joblib")

        e_preds = self.energy_model.predict(X_e_test)
        e_rf_mae = float(mean_absolute_error(y_e_test, e_preds))
        e_rf_rmse = float(np.sqrt(mean_squared_error(y_e_test, e_preds)))
        e_rf_r2 = float(r2_score(y_e_test, e_preds))
        e_base_mae = float(mean_absolute_error(y_e_test, e_baseline.predict(X_e_test)))
        e_physics_mae = float(mean_absolute_error(y_e_test, X_e_test["distance_km"] / 6.0))

        # --- Model 2: Charging Wait Time ---
        w_df = generate_wait_time_dataset(n_samples=1000, seed=99)
        w_features = ["queue_length", "available_ports", "hour_of_day", "historical_demand", "avg_charging_duration_min"]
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
            "energy_model": {
                "algorithm": "RandomForestRegressor",
                "train_samples": len(X_e_train),
                "test_samples": len(X_e_test),
                "rf_mae_kwh": round(e_rf_mae, 3),
                "rf_rmse_kwh": round(e_rf_rmse, 3),
                "rf_r2": round(e_rf_r2, 3),
                "baseline_mae_kwh": round(e_base_mae, 3),
                "physics_baseline_mae_kwh": round(e_physics_mae, 3),
                "improvement_pct": round((1.0 - e_rf_mae / e_base_mae) * 100.0, 1),
                "feature_importances": {
                    f: round(float(imp), 3)
                    for f, imp in sorted(zip(e_features, self.energy_model.feature_importances_), key=lambda x: -x[1])
                },
            },
            "wait_time_model": {
                "algorithm": "RandomForestRegressor",
                "train_samples": len(X_w_train),
                "test_samples": len(X_w_test),
                "rf_mae_min": round(w_rf_mae, 3),
                "rf_rmse_min": round(w_rf_rmse, 3),
                "rf_r2": round(w_rf_r2, 3),
                "baseline_mae_min": round(w_base_mae, 3),
                "improvement_pct": round((1.0 - w_rf_mae / w_base_mae) * 100.0, 1),
                "feature_importances": {
                    f: round(float(imp), 3)
                    for f, imp in sorted(zip(w_features, self.wait_model.feature_importances_), key=lambda x: -x[1])
                },
            },
        }
        save_dir = Path(__file__).parent / "saved"
        (save_dir / "metrics.json").write_text(json.dumps(self.metrics, indent=2), encoding="utf-8")

    def predict_energy_kwh(
        self,
        distance_km: float,
        avg_speed_kmh: float,
        traffic_density: float,
        elevation_gain_m: float,
        temperature_c: float,
        efficiency_km_per_kwh: float = 6.0,
    ) -> float:
        df = pd.DataFrame(
            [
                {
                    "distance_km": distance_km,
                    "avg_speed_kmh": avg_speed_kmh,
                    "traffic_density": traffic_density,
                    "elevation_gain_m": elevation_gain_m,
                    "temperature_c": temperature_c,
                }
            ]
        )
        raw_pred = float(self.energy_model.predict(df)[0])
        # Scale gently by vehicle efficiency relative to 6.0 km/kWh baseline
        scaled = raw_pred * (6.0 / max(efficiency_km_per_kwh, 1.0))
        return round(max(scaled, 0.5), 2)

    def predict_wait_time_min(
        self,
        queue_length: int,
        available_ports: int,
        hour_of_day: int,
        historical_demand: float,
        avg_charging_duration_min: float,
    ) -> float:
        df = pd.DataFrame(
            [
                {
                    "queue_length": queue_length,
                    "available_ports": available_ports,
                    "hour_of_day": hour_of_day,
                    "historical_demand": historical_demand,
                    "avg_charging_duration_min": avg_charging_duration_min,
                }
            ]
        )
        pred = float(self.wait_model.predict(df)[0])
        return round(max(pred, 0.0), 1)

    def get_evaluation_metrics(self) -> Dict[str, Any]:
        return self.metrics


ml_service = EVRouteMLService()
