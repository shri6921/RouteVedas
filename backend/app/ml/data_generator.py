import numpy as np
import pandas as pd


def generate_energy_dataset(n_samples: int = 1000, seed: int = 42) -> pd.DataFrame:
    """
    Generate synthetic EV energy consumption data.
    Features: distance_km, avg_speed_kmh, traffic_density (0-1),
              elevation_gain_m, temperature_c
    Target: energy_kwh
    """
    rng = np.random.default_rng(seed)
    distance_km = rng.uniform(10.0, 400.0, n_samples)
    avg_speed_kmh = rng.uniform(25.0, 105.0, n_samples)
    traffic_density = rng.uniform(0.05, 0.95, n_samples)
    elevation_gain_m = rng.uniform(0.0, 1200.0, n_samples)
    temperature_c = rng.uniform(5.0, 45.0, n_samples)

    # Physics-inspired energy model (base ~0.165 kWh/km)
    base_kwh = distance_km * 0.165
    speed_factor = 1.0 + 0.0025 * np.maximum(avg_speed_kmh - 65.0, 0.0)
    traffic_factor = 1.0 + 0.22 * traffic_density
    elevation_kwh = elevation_gain_m * 0.0045
    temp_penalty = 1.0 + 0.006 * np.abs(temperature_c - 22.0)

    noise = rng.normal(0.0, 0.6, n_samples)
    energy_kwh = np.clip(
        base_kwh * speed_factor * traffic_factor * temp_penalty + elevation_kwh + noise,
        1.0,
        None,
    )

    return pd.DataFrame(
        {
            "distance_km": np.round(distance_km, 2),
            "avg_speed_kmh": np.round(avg_speed_kmh, 1),
            "traffic_density": np.round(traffic_density, 3),
            "elevation_gain_m": np.round(elevation_gain_m, 1),
            "temperature_c": np.round(temperature_c, 1),
            "energy_kwh": np.round(energy_kwh, 2),
        }
    )


def generate_wait_time_dataset(n_samples: int = 1000, seed: int = 99) -> pd.DataFrame:
    """
    Generate synthetic charging station waiting time data.
    Features: queue_length, available_ports, hour_of_day,
              historical_demand (0-1), avg_charging_duration_min
    Target: wait_time_min
    """
    rng = np.random.default_rng(seed)
    available_ports = rng.integers(0, 6, n_samples)
    queue_length = np.where(
        available_ports > 0,
        rng.integers(0, 2, n_samples),
        rng.integers(1, 7, n_samples),
    )
    hour_of_day = rng.integers(0, 24, n_samples)
    historical_demand = rng.uniform(0.1, 0.95, n_samples)
    avg_charging_duration_min = rng.uniform(18.0, 55.0, n_samples)

    peak_hour = ((hour_of_day >= 8) & (hour_of_day <= 11)) | ((hour_of_day >= 17) & (hour_of_day <= 21))
    peak_penalty = np.where(peak_hour, 5.0, 0.0)

    wait_time_min = np.where(
        available_ports > 0,
        np.clip(queue_length * 3.0 + historical_demand * 4.0 + rng.normal(0, 1.0, n_samples), 0.0, 12.0),
        np.clip(
            queue_length * (avg_charging_duration_min * 0.45)
            + historical_demand * 8.0
            + peak_penalty
            + rng.normal(0, 2.5, n_samples),
            5.0,
            120.0,
        ),
    )

    return pd.DataFrame(
        {
            "queue_length": queue_length,
            "available_ports": available_ports,
            "hour_of_day": hour_of_day,
            "historical_demand": np.round(historical_demand, 3),
            "avg_charging_duration_min": np.round(avg_charging_duration_min, 1),
            "wait_time_min": np.round(wait_time_min, 1),
        }
    )
