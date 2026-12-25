"""Physics-based EV energy enhancements for RouteVedas - REAL DATA VERSION."""
import requests

# --- REAL DATA FETCHERS ---

def get_real_elevation(lat1: float, lon1: float, lat2: float, lon2: float, distance_km: float):
    """Fetches REAL elevation difference using Open-Meteo (No API Key needed)."""
    try:
        url = f"https://api.open-meteo.com/v1/elevation?latitude={lat1},{lat2}&longitude={lon1},{lon2}"
        response = requests.get(url, timeout=3)

        if response.ok:
            data = response.json()
            elevations = data.get('elevation', [])

            if len(elevations) == 2:
                elev_diff = elevations[1] - elevations[0]
                baseline_undulation = distance_km * 2.0

                if elev_diff > 0:
                    climb = elev_diff + baseline_undulation
                    descent = baseline_undulation
                else:
                    climb = baseline_undulation
                    descent = abs(elev_diff) + baseline_undulation

                return climb, descent
    except Exception:
        pass

    return distance_km * 3.0, distance_km * 3.0


def get_ambient_temp(lat: float, lon: float) -> float:
    """Fetches real-time ambient temperature. Falls back to 30°C."""
    try:
        url = f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current_weather=true"
        response = requests.get(url, timeout=3)
        if response.ok:
            return float(response.json()['current_weather']['temperature'])
    except Exception:
        pass
    return 30.0


# --- PHYSICS FORMULAS ---

EV_MASS_KG = 1600.0
GRAVITY = 9.81
DRIVETRAIN_EFF = 0.85
REGEN_EFF = 0.65
WH_PER_KWH = 3_600_000

def compute_elevation_energy(climb_meters: float, descent_meters: float) -> dict:
    climb_kwh = (EV_MASS_KG * GRAVITY * climb_meters) / (WH_PER_KWH * DRIVETRAIN_EFF)
    regen_kwh = (EV_MASS_KG * GRAVITY * descent_meters * REGEN_EFF) / WH_PER_KWH
    return {
        "climb_kwh": round(climb_kwh, 3),
        "regen_recovered_kwh": round(regen_kwh, 3),
        "net_elevation_kwh": round(climb_kwh - regen_kwh, 3),
    }

def compute_temp_derating(ambient_temp_c: float, rated_kwh: float = 30.0) -> dict:
    factor = max(0.70, min(1.0, 1.0 - 0.005 * abs(ambient_temp_c - 25.0)))
    impact_pct = round((1 - factor) * 100, 1)
    return {
        "temp_factor": round(factor, 3),
        "usable_kwh": round(rated_kwh * factor, 2),
        "impact_pct": impact_pct,
        "note": f"At {ambient_temp_c}°C, usable range reduced by ~{impact_pct}%" if impact_pct > 0 else "Optimal battery temperature",
    }

def compute_trip_economics(distance_km: float, energy_kwh: float, price_per_kwh: float = 12.0) -> dict:
    ev_cost = energy_kwh * price_per_kwh
    petrol_cost = (distance_km / 15.0) * 105.0
    return {
        "estimated_cost_inr": round(ev_cost),
        "petrol_equivalent_inr": round(petrol_cost),
        "savings_inr": round(max(0.0, petrol_cost - ev_cost)),
    }

def compute_carbon_footprint(distance_km: float, energy_kwh: float) -> dict:
    ev_co2 = energy_kwh * 0.7
    petrol_co2 = (distance_km / 15.0) * 2.31
    saved = max(0.0, petrol_co2 - ev_co2)
    return {
        "ev_co2_kg": round(ev_co2, 2),
        "petrol_co2_kg": round(petrol_co2, 2),
        "co2_saved_kg": round(saved, 2),
        "trees_equivalent": round(saved / 21.0, 2),
    }