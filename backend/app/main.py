import os
from pathlib import Path

_env_file = Path(__file__).resolve().parent.parent / ".env"
if _env_file.exists():
    for _line in _env_file.read_text(encoding="utf-8").splitlines():
        if "=" in _line and not _line.strip().startswith("#"):
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip())

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from pydantic import BaseModel
from app.db import get_feedback_count, save_feedback
from app.ml.models import ml_service
from app.schemas import RoutePlanRequest, RoutePlanResponse
from app.services.optimizer import optimize_routes
from app.services.routing import (
    TOMTOM_API_KEY,
    fetch_alternative_routes,
    fetch_live_temperature,
    fetch_route_live_traffic,
    geocode_place,
    suggest_places,
)
from app.services.stations import get_nearby_stations

app = FastAPI(title="EV SmartRoute AI API", version="1.1.0")

_raw_origins = os.getenv("CORS_ORIGINS", "*").strip()
_cors_origins = ["*"] if _raw_origins == "*" else [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=_cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "feedback_logs": get_feedback_count(),
        "live_traffic_enabled": bool(TOMTOM_API_KEY),
    }


@app.get("/api/config")
def client_config():
    return {
        "has_tomtom_key": bool(TOMTOM_API_KEY),
        "tomtom_tile_key": TOMTOM_API_KEY or "",
    }


class TripFeedbackRequest(BaseModel):
    distance_km: float
    avg_speed_kmh: float
    traffic_density: float
    elevation_gain_m: float
    temperature_c: float = 28.0
    predicted_kwh: float
    actual_kwh: float


@app.post("/api/trip-feedback")
def log_trip_feedback(req: TripFeedbackRequest):
    save_feedback(
        req.distance_km,
        req.avg_speed_kmh,
        req.traffic_density,
        req.elevation_gain_m,
        req.temperature_c,
        req.predicted_kwh,
        req.actual_kwh,
    )
    return {"status": "logged", "total_feedback_logs": get_feedback_count()}


@app.get("/api/model-metrics")
def model_metrics():
    return ml_service.get_evaluation_metrics()


@app.get("/api/predict-energy")
def predict_energy(
    distance_km: float,
    avg_speed_kmh: float = 60.0,
    traffic_density: float = 0.4,
    elevation_gain_m: float = 200.0,
    temperature_c: float = 28.0,
    efficiency_km_per_kwh: float = 6.0,
):
    return {
        "predicted_energy_kwh": ml_service.predict_energy_kwh(
            distance_km, avg_speed_kmh, traffic_density, elevation_gain_m, temperature_c, efficiency_km_per_kwh
        )
    }


@app.get("/api/predict-wait")
def predict_wait(
    queue_length: int = 1,
    available_ports: int = 1,
    hour_of_day: int = 18,
    historical_demand: float = 0.5,
    avg_charging_duration_min: float = 30.0,
):
    return {
        "predicted_wait_min": ml_service.predict_wait_time_min(
            queue_length, available_ports, hour_of_day, historical_demand, avg_charging_duration_min
        )
    }


@app.get("/api/suggest")
async def suggest(q: str):
    return {"suggestions": await suggest_places(q)}


@app.get("/api/stations/nearby")
def nearby_stations(lat: float, lon: float, radius_km: float = 20.0):
    return {"stations": get_nearby_stations(lat, lon, radius_km)}


@app.post("/api/plan-route", response_model=RoutePlanResponse)
async def plan_route(req: RoutePlanRequest):
    origin = await geocode_place(req.origin)
    if not origin:
        raise HTTPException(status_code=404, detail=f"Could not geocode origin: {req.origin}")

    destination = await geocode_place(req.destination)
    if not destination:
        raise HTTPException(status_code=404, detail=f"Could not geocode destination: {req.destination}")

    raw_routes, route_src = await fetch_alternative_routes(origin["lat"], origin["lon"], destination["lat"], destination["lon"])
    live_temp = await fetch_live_temperature(origin["lat"], origin["lon"])
    live_traffic, traffic_src = await fetch_route_live_traffic(origin["lat"], origin["lon"], destination["lat"], destination["lon"])
    combined_traffic_src = route_src if "TomTom" in route_src else traffic_src

    result = optimize_routes(
        raw_routes=raw_routes,
        battery_pct=req.battery_pct,
        battery_capacity_kwh=req.battery_capacity_kwh,
        efficiency_km_per_kwh=req.efficiency_km_per_kwh,
        min_reserve_pct=req.min_reserve_pct,
        temperature_c=live_temp,
        traffic_mode=req.traffic_mode,
        traffic_level=req.traffic_level,
        ac_on=req.ac_on,
        demo_scenario=req.demo_scenario or "normal",
        live_traffic_density=live_traffic,
        traffic_source=combined_traffic_src,
        excluded_station_ids=req.excluded_station_ids,
    )

    return {"origin": origin, "destination": destination, **result}
