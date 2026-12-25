"""Enriches route API responses with REAL physics, economics, and ESG metrics."""
from .physics_enhancements import (
    compute_elevation_energy,
    compute_temp_derating,
    compute_trip_economics,
    compute_carbon_footprint,
    get_real_elevation,
    get_ambient_temp,
)

def enrich_route(
    route: dict,
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    rated_kwh: float = 30.0,
) -> dict:
    """Enriches route with REAL physics and weather data."""
    out = dict(route)
    d_km = route.get("distance_km", 0)
    e_kwh = route.get("predicted_energy_kwh") or route.get("energy_kwh") or 0

    climb, descent = get_real_elevation(origin_lat, origin_lon, dest_lat, dest_lon, d_km)
    ambient_temp = get_ambient_temp(origin_lat, origin_lon)

    out["physics"] = compute_elevation_energy(climb, descent)
    out["temperature"] = compute_temp_derating(ambient_temp, rated_kwh=rated_kwh)
    out["economics"] = compute_trip_economics(d_km, e_kwh)
    out["carbon"] = compute_carbon_footprint(d_km, e_kwh)

    out["data_sources"] = {
        "elevation": "Open-Meteo Real API (No Key)",
        "temperature": f"Open-Meteo Live ({ambient_temp}°C)",
    }

    return out