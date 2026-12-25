import numpy as np
import pandas as pd


SIMPLE_PHYSICS_RATE_KWH_PER_KM = 0.165


def compute_simple_physics_kwh(distance_km: pd.Series | np.ndarray) -> np.ndarray:
    """Distance-only physics baseline: constant 0.165 kWh/km * distance_km."""
    return np.asarray(distance_km, dtype=float) * SIMPLE_PHYSICS_RATE_KWH_PER_KM


def compute_full_physics_rate(df: pd.DataFrame) -> np.ndarray:
    """
    Full physics-inspired energy rate baseline (kWh/km):
    0.160 + 0.00055 * max(speed - 60, 0)
          + 0.038 * traffic_density
          + 0.0042 * elevation_per_km
          + 0.0012 * |temperature_c - 22|
          + 0.014 * cabin_ac_load
    """
    avg_speed_kmh = np.asarray(df["avg_speed_kmh"], dtype=float)
    traffic_density = np.asarray(df["traffic_density"], dtype=float)
    elevation_per_km = np.asarray(df["elevation_per_km"], dtype=float)
    temperature_c = np.asarray(df["temperature_c"], dtype=float)
    cabin_ac_load = np.asarray(df["cabin_ac_load"], dtype=float)

    base_rate = 0.160
    speed_penalty = 0.00055 * np.maximum(avg_speed_kmh - 60.0, 0.0)
    traffic_penalty = 0.038 * traffic_density
    elevation_penalty = 0.0042 * elevation_per_km
    temp_penalty = 0.0012 * np.abs(temperature_c - 22.0)
    ac_penalty = 0.014 * cabin_ac_load
    return np.clip(
        base_rate + speed_penalty + traffic_penalty + elevation_penalty + temp_penalty + ac_penalty,
        0.11,
        0.38,
    )


def compute_full_physics_kwh(df: pd.DataFrame) -> np.ndarray:
    return compute_full_physics_rate(df) * np.asarray(df["distance_km"], dtype=float)


def generate_energy_dataset(n_samples: int = 1200, seed: int = 42) -> pd.DataFrame:
    """
    Generate synthetic EV energy consumption rate (kWh/km) data.
    Features: avg_speed_kmh, traffic_density (0-1), elevation_per_km (m/km),
              temperature_c, cabin_ac_load (0 or 1)
    Target: energy_rate_kwh_per_km
    """
    rng = np.random.default_rng(seed)
    distance_km = rng.uniform(15.0, 380.0, n_samples)
    avg_speed_kmh = rng.uniform(25.0, 105.0, n_samples)
    traffic_density = rng.uniform(0.05, 0.95, n_samples)
    elevation_gain_m = rng.uniform(0.0, 1200.0, n_samples)
    elevation_per_km = np.clip(elevation_gain_m / distance_km, 0.0, 25.0)
    temperature_c = rng.uniform(5.0, 45.0, n_samples)
    cabin_ac_load = rng.integers(0, 2, n_samples)

    # Physics-inspired energy rate (base ~0.160 kWh/km)
    base_rate = 0.160
    speed_penalty = 0.00055 * np.maximum(avg_speed_kmh - 60.0, 0.0)
    traffic_penalty = 0.038 * traffic_density
    elevation_penalty = 0.0042 * elevation_per_km
    temp_penalty = 0.0012 * np.abs(temperature_c - 22.0)
    ac_penalty = 0.014 * cabin_ac_load

    noise = rng.normal(0.0, 0.004, n_samples)
    energy_rate = np.clip(
        base_rate + speed_penalty + traffic_penalty + elevation_penalty + temp_penalty + ac_penalty + noise,
        0.11,
        0.38,
    )

    return pd.DataFrame(
        {
            "distance_km": np.round(distance_km, 2),
            "avg_speed_kmh": np.round(avg_speed_kmh, 1),
            "traffic_density": np.round(traffic_density, 3),
            "elevation_per_km": np.round(elevation_per_km, 2),
            "temperature_c": np.round(temperature_c, 1),
            "cabin_ac_load": cabin_ac_load,
            "energy_rate_kwh_per_km": np.round(energy_rate, 4),
            "energy_kwh": np.round(energy_rate * distance_km, 2),
        }
    )


def generate_wait_time_dataset(n_samples: int = 1200, seed: int = 99) -> pd.DataFrame:
    """
    Generate synthetic charging station waiting time data without raw queue_length leakage.
    Features: available_ports, avg_charging_duration_min, historical_demand (0-1),
              hour_of_day, nearby_traffic_density (0-1), station_power_kw
    Target: wait_time_min
    """
    rng = np.random.default_rng(seed)
    available_ports = rng.integers(0, 6, n_samples)
    avg_charging_duration_min = rng.uniform(18.0, 52.0, n_samples)
    historical_demand = rng.uniform(0.10, 0.95, n_samples)
    hour_of_day = rng.integers(0, 24, n_samples)
    nearby_traffic_density = rng.uniform(0.10, 0.95, n_samples)
    station_power_kw = rng.choice([50.0, 60.0, 120.0, 150.0], size=n_samples)

    peak_hour = ((hour_of_day >= 8) & (hour_of_day <= 11)) | ((hour_of_day >= 17) & (hour_of_day <= 21))
    peak_factor = np.where(peak_hour, 6.5, 0.0)
    power_relief = np.where(station_power_kw >= 120.0, -2.5, 1.5)

    base_wait = np.where(
        available_ports > 0,
        np.clip(
            historical_demand * 5.5
            + nearby_traffic_density * 3.0
            + (peak_factor * 0.25)
            - available_ports * 0.6
            + rng.normal(0, 0.9, n_samples),
            0.0,
            12.0,
        ),
        np.clip(
            (avg_charging_duration_min * 0.55)
            + (historical_demand * 18.0)
            + (nearby_traffic_density * 9.0)
            + peak_factor
            + power_relief
            + rng.normal(0, 2.2, n_samples),
            6.0,
            75.0,
        ),
    )

    return pd.DataFrame(
        {
            "available_ports": available_ports,
            "avg_charging_duration_min": np.round(avg_charging_duration_min, 1),
            "historical_demand": np.round(historical_demand, 3),
            "hour_of_day": hour_of_day,
            "nearby_traffic_density": np.round(nearby_traffic_density, 3),
            "station_power_kw": station_power_kw,
            "wait_time_min": np.round(base_wait, 1),
        }
    )
