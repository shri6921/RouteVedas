import json
import uuid
import os
import sqlite3
from pathlib import Path
from typing import List, Optional

_env_file = Path(__file__).resolve().parent.parent / ".env"
if _env_file.exists():
    for _line in _env_file.read_text(encoding="utf-8").splitlines():
        if "=" in _line and not _line.strip().startswith("#"):
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip())

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.db import (
    DuplicateEmailError,
    create_token,
    get_db_engine,
    create_user,
    delete_journey,
    get_feedback_count,
    get_feedback_rows,
    create_reservation,
    list_reservations,
    get_or_create_demo_user,
    get_user_by_token,
    list_journeys,
    save_feedback,
    save_journey,
    verify_user,
)
from app.ml.models import ml_service
from app.schemas import RoutePlanRequest, RoutePlanResponse
from app.services.optimizer import optimize_routes
from app.services.demo_cache import get_cached_corridor
from app.services.route_enrichment import enrich_route
from app.services.routing import (
    TOMTOM_API_KEY,
    fetch_alternative_routes,
    fetch_live_temperature,
    fetch_route_live_traffic,
    geocode_place,
    suggest_places,
)
from app.services.stations import get_nearby_stations, update_ocpp_station_status, get_ocpp_overrides

app = FastAPI(title="RouteVedas EV Routing API", version="1.3.0")

_raw_origins = os.getenv("CORS_ORIGINS", "*").strip()
_cors_origins = ["*"] if _raw_origins == "*" else [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=_cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _extract_user(authorization: Optional[str]):
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    token = parts[1].strip() if len(parts) == 2 and parts[0].lower() == "bearer" else parts[0].strip()
    return get_user_by_token(token)


def _require_user(authorization: Optional[str]):
    user = _extract_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in or use Demo Mode.")
    return user


# ==================== AUTH ENDPOINTS ====================
class SignupRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=1, max_length=128)


@app.post("/api/auth/signup")
def auth_signup(req: SignupRequest):
    try:
        user = create_user(req.name, req.email, req.password)
    except (DuplicateEmailError, sqlite3.IntegrityError):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    token = create_token(user["id"])
    return {"token": token, "user": user}


@app.post("/api/auth/login")
def auth_login(req: LoginRequest):
    user = verify_user(req.email, req.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_token(user["id"])
    return {"token": token, "user": user}


@app.post("/api/auth/demo")
def auth_demo():
    user = get_or_create_demo_user()
    token = create_token(user["id"])
    return {"token": token, "user": user}


@app.get("/api/auth/me")
def auth_me(authorization: Optional[str] = Header(default=None)):
    return {"user": _require_user(authorization)}


# ==================== JOURNEY HISTORY ENDPOINTS ====================
class JourneyCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    origin: str = ""
    destination: str = ""
    mode: str = "planned"  # planned | live | simulated
    distance_km: float = 0.0
    duration_min: float = 0.0
    avg_speed_kmh: float = 0.0
    energy_kwh: float = 0.0
    fuel_saved_inr: float = 0.0
    co2_saved_kg: float = 0.0
    notes: str = ""
    geometry: List[List[float]] = Field(default_factory=list)


@app.get("/api/journeys")
def get_user_journeys(authorization: Optional[str] = Header(default=None)):
    user = _require_user(authorization)
    return {"journeys": list_journeys(user["id"])}


@app.post("/api/journeys")
def create_user_journey(req: JourneyCreateRequest, authorization: Optional[str] = Header(default=None)):
    user = _require_user(authorization)
    saved = save_journey(
        user_id=user["id"],
        title=req.title,
        origin=req.origin,
        destination=req.destination,
        mode=req.mode,
        distance_km=req.distance_km,
        duration_min=req.duration_min,
        avg_speed_kmh=req.avg_speed_kmh,
        energy_kwh=req.energy_kwh,
        fuel_saved_inr=req.fuel_saved_inr,
        co2_saved_kg=req.co2_saved_kg,
        notes=req.notes,
        geometry=req.geometry,
    )
    return {"journey": saved}


@app.delete("/api/journeys/{journey_id}")
def remove_user_journey(journey_id: int, authorization: Optional[str] = Header(default=None)):
    user = _require_user(authorization)
    ok = delete_journey(user["id"], journey_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Journey not found.")
    return {"status": "deleted", "id": journey_id}


# ==================== EXISTING ROUTEVEDAS ENDPOINTS ====================
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "feedback_logs": get_feedback_count(),
        "live_traffic_enabled": bool(TOMTOM_API_KEY),
        "database": get_db_engine(),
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


@app.get("/api/ml/evaluation")
def ml_evaluation():
    return ml_service.get_evaluation_metrics()

@app.get("/api/ml/real-validation")
def ml_real_validation():
    val_path = Path(__file__).resolve().parent / "ml" / "saved" / "validation_ved.json"
    if not val_path.exists():
        return {"available": False}
    try:
        data = json.loads(val_path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            data.setdefault("available", True)
            return data
    except Exception:
        pass
    return {"available": False}


class SimulateCalibrationRequest(BaseModel):
    n_samples: int = 25
    real_world_bias_pct: float = 0.08


@app.post("/api/ml/simulate-calibration")
def ml_simulate_calibration(req: SimulateCalibrationRequest = SimulateCalibrationRequest()):
    return ml_service.simulate_calibration(
        n_samples=req.n_samples,
        real_world_bias_pct=req.real_world_bias_pct,
    )


@app.get("/api/ml/feedback-summary")
def ml_feedback_summary():
    rows = get_feedback_rows(limit=200)
    if not rows:
        return {
            "total_feedback_logs": 0,
            "mae_kwh": None,
            "mean_bias_kwh": None,
            "note": "No live trip feedback logged yet. Use POST /api/trip-feedback to record actual trip kWh.",
        }
    diffs = [float(r["actual_kwh"]) - float(r["predicted_kwh"]) for r in rows]
    mae = sum(abs(d) for d in diffs) / len(diffs)
    bias = sum(diffs) / len(diffs)
    return {
        "total_feedback_logs": len(rows),
        "mae_kwh": round(mae, 3),
        "mean_bias_kwh": round(bias, 3),
        "recent_rows": rows[:5],
    }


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
    cached = get_cached_corridor(req.origin, req.destination)
    try:
        origin = await geocode_place(req.origin)
    except Exception:
        origin = None
    if not origin and cached:
        origin = cached["origin"]
    if not origin:
        raise HTTPException(status_code=404, detail=f"Could not geocode origin: {req.origin}")

    try:
        destination = await geocode_place(req.destination)
    except Exception:
        destination = None
    if not destination and cached:
        destination = cached["destination"]
    if not destination:
        raise HTTPException(status_code=404, detail=f"Could not geocode destination: {req.destination}")

    try:
        raw_routes, route_src = await fetch_alternative_routes(origin["lat"], origin["lon"], destination["lat"], destination["lon"])
    except Exception:
        raw_routes, route_src = [], "Unavailable"

    if not raw_routes and cached:
        raw_routes = list(cached["routes"])
        route_src = "Cached Fallback Data (Demo Offline Snapshot)"

    try:
        live_temp = await fetch_live_temperature(origin["lat"], origin["lon"])
    except Exception:
        live_temp = req.temperature_c

    try:
        live_traffic, traffic_src = await fetch_route_live_traffic(origin["lat"], origin["lon"], destination["lat"], destination["lon"])
    except Exception:
        live_traffic, traffic_src = None, "Cached Fallback Data"

    combined_traffic_src = route_src if ("TomTom" in route_src or "Cached" in route_src) else traffic_src

    result = optimize_routes(
        raw_routes=raw_routes,
        battery_pct=req.battery_pct,
        battery_capacity_kwh=req.battery_capacity_kwh,
        efficiency_km_per_kwh=req.efficiency_km_per_kwh,
        min_reserve_pct=req.reserve_soc if req.reserve_soc is not None else req.min_reserve_pct,
        temperature_c=live_temp,
        traffic_mode=req.traffic_mode,
        traffic_level=req.traffic_level,
        ac_on=req.ac_on,
        demo_scenario=req.demo_scenario or "normal",
        live_traffic_density=live_traffic,
        traffic_source=combined_traffic_src,
        excluded_station_ids=req.excluded_station_ids,
    )
    result["routes"] = [
        result["routes"] = [
        enrich_route(
            route,
            origin["lat"],
            origin["lon"],
            destination["lat"],
            destination["lon"],
            rated_kwh=req.battery_capacity_kwh,
        )
        for route in result["routes"]
    ]
        for route in result["routes"]
    ]

    return {"origin": origin, "destination": destination, **result}


# ==================== MULTI-STOP HIGHWAY PLANNER ====================
class MultiStopPlanRequest(BaseModel):
    waypoints: List[str] = Field(..., min_length=2, json_schema_extra={"example": ["Pune", "Mumbai", "Surat"]})
    battery_pct: float = Field(25.0, ge=1.0, le=100.0)
    battery_capacity_kwh: float = Field(60.0, gt=5.0, le=200.0)
    efficiency_km_per_kwh: float = Field(6.0, gt=1.0, le=15.0)
    min_reserve_pct: float = Field(15.0, ge=5.0, le=50.0)
    temperature_c: float = Field(28.0, ge=-10.0, le=55.0)
    ac_on: bool = False
    demo_scenario: str = "normal"


@app.post("/api/plan-multistop")
async def plan_multistop(req: MultiStopPlanRequest):
    if len(req.waypoints) < 2:
        raise HTTPException(status_code=400, detail="Provide at least 2 waypoints (origin and destination).")
    legs = []
    cur_soc = float(req.battery_pct)
    total_km = 0.0
    total_drive_min = 0.0
    total_charge_min = 0.0
    total_wait_min = 0.0
    cum_km = 0.0
    combined_soc = [{"km": 0.0, "soc": round(cur_soc, 1), "label": req.waypoints[0]}]
    charger_sequence = []
    all_feasible = True
    used_cache = False

    for i in range(len(req.waypoints) - 1):
        src_name = req.waypoints[i].strip()
        dst_name = req.waypoints[i + 1].strip()
        cached = get_cached_corridor(src_name, dst_name)
        try:
            src_geo = await geocode_place(src_name)
            dst_geo = await geocode_place(dst_name)
        except Exception:
            src_geo = None
            dst_geo = None
        if not src_geo and cached:
            src_geo = cached["origin"]
            used_cache = True
        if not dst_geo and cached:
            dst_geo = cached["destination"]
            used_cache = True
        if not src_geo or not dst_geo:
            raise HTTPException(status_code=404, detail=f"Could not geocode leg: {src_name} → {dst_name}")

        try:
            raw_routes, r_src = await fetch_alternative_routes(src_geo["lat"], src_geo["lon"], dst_geo["lat"], dst_geo["lon"])
        except Exception:
            raw_routes, r_src = [], "Unavailable"
        if not raw_routes and cached:
            raw_routes = list(cached["routes"])
            r_src = "Cached Fallback Data"
            used_cache = True

        res = optimize_routes(
            raw_routes=raw_routes,
            battery_pct=cur_soc,
            battery_capacity_kwh=req.battery_capacity_kwh,
            efficiency_km_per_kwh=req.efficiency_km_per_kwh,
            min_reserve_pct=req.min_reserve_pct,
            temperature_c=req.temperature_c,
            traffic_mode="simulated",
            traffic_level="medium",
            ac_on=req.ac_on,
            demo_scenario=req.demo_scenario,
            traffic_source=r_src,
        )
        best = next((r for r in res["routes"] if r["id"] == res["recommended_route_id"]), res["routes"][0] if res["routes"] else None)
        if not best:
            continue
        if not best["is_feasible"]:
            all_feasible = False

        leg_km = float(best["distance_km"])
        for pt in best.get("soc_profile", [])[1:]:
            combined_soc.append({
                "km": round(cum_km + float(pt["km"]), 1),
                "soc": float(pt["soc"]),
                "station": pt.get("station", ""),
            })
        for st in best.get("charging_stops", []):
            charger_sequence.append({
                "leg": f"{src_name} → {dst_name}",
                "name": st["name"],
                "power_kw": st["power_kw"],
                "arrival_pct": st.get("arrival_pct"),
                "departure_pct": st.get("departure_pct"),
                "charge_time_min": st.get("charge_time_min"),
                "predicted_wait_min": st.get("predicted_wait_min"),
                "detour_min": st.get("detour_min", 0.0),
                "selection_reason": st.get("selection_reason", ""),
                "rejected_reason": st.get("rejected_reason", ""),
            })

        total_km += leg_km
        total_drive_min += float(best["drive_time_min"])
        total_charge_min += float(best["charging_time_min"])
        total_wait_min += float(best["waiting_time_min"])
        cum_km += leg_km
        cur_soc = max(float(req.min_reserve_pct), float(best["arrival_battery_pct"])) if best["is_feasible"] else float(best["arrival_battery_pct"])
        legs.append({
            "origin": src_name,
            "destination": dst_name,
            "distance_km": best["distance_km"],
            "drive_time_min": best["drive_time_min"],
            "charging_time_min": best["charging_time_min"],
            "waiting_time_min": best["waiting_time_min"],
            "total_time_min": best["total_time_min"],
            "predicted_energy_kwh": best["predicted_energy_kwh"],
            "arrival_battery_pct": best["arrival_battery_pct"],
            "is_feasible": best["is_feasible"],
            "stops_count": len(best["charging_stops"]),
        })

    return {
        "waypoints": req.waypoints,
        "all_feasible": all_feasible,
        "data_source": "Cached Fallback Data" if used_cache else "Live/Estimated Routing",
        "total_distance_km": round(total_km, 1),
        "total_drive_time_min": round(total_drive_min, 1),
        "total_charging_time_min": round(total_charge_min, 1),
        "total_waiting_time_min": round(total_wait_min, 1),
        "total_time_min": round(total_drive_min + total_charge_min + total_wait_min, 1),
        "final_soc_pct": round(cur_soc, 1),
        "charger_sequence": charger_sequence,
        "legs": legs,
        "soc_profile": combined_soc,
    }


# ==================== OCPP 2.0.1 RESERVATIONS & WEBHOOK SIMULATOR ====================
class ReservationRequest(BaseModel):
    station_id: str
    station_name: str
    arrival_eta_min: float = 45.0
    power_kw: float = 60.0
    amount_inr: int = 199


@app.post("/api/reservations")
def reserve_slot(req: ReservationRequest):
    booking_id = f"RV-{uuid.uuid4().hex[:6].upper()}"
    return create_reservation(
        booking_id=booking_id,
        station_id=req.station_id,
        station_name=req.station_name,
        arrival_eta_min=req.arrival_eta_min,
        power_kw=req.power_kw,
        amount_inr=req.amount_inr,
    )


@app.get("/api/reservations")
def get_reservations():
    return {"reservations": list_reservations(limit=25)}


class OcppWebhookRequest(BaseModel):
    station_id: str
    available_ports: int = Field(..., ge=0, le=20)
    queue_length: int = Field(0, ge=0, le=20)
    status: str = "Available"


@app.post("/api/ocpp/webhook")
def ocpp_webhook(req: OcppWebhookRequest, x_ocpp_token: Optional[str] = Header(default=None, alias="X-OCPP-Token")):
    expected = os.getenv("OCPP_WEBHOOK_TOKEN", "").strip()
    if expected and x_ocpp_token != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing X-OCPP-Token header.")
    entry = update_ocpp_station_status(
        station_id=req.station_id,
        available_ports=req.available_ports,
        queue_length=req.queue_length,
        status=req.status,
    )
    return {
        "label": "Digital Twin Live Update",
        "protocol": "OCPP 2.0.1 (Simulated Webhook)",
        "override": entry,
    }


@app.get("/api/ocpp/status")
def ocpp_status():
    return {"overrides": get_ocpp_overrides(), "label": "OCPP 2.0.1 Digital Twin Store"}


class TelemetryInjectRequest(BaseModel):
    soc_pct: float = Field(..., ge=1.0, le=100.0)
    battery_temp_c: float = Field(29.0, ge=-10.0, le=65.0)
    voltage_v: float = Field(396.0, ge=200.0, le=900.0)
    current_a: float = Field(0.0, ge=-400.0, le=400.0)


@app.post("/api/telemetry/inject")
def telemetry_inject(req: TelemetryInjectRequest):
    health_note = (
        "Thermal derating risk (battery >42°C)"
        if req.battery_temp_c > 42.0
        else "Pack temperature nominal"
    )
    return {
        "label": "Simulated BMS/OBD-II Telemetry",
        "soc_pct": round(req.soc_pct, 1),
        "battery_temp_c": round(req.battery_temp_c, 1),
        "voltage_v": round(req.voltage_v, 1),
        "current_a": round(req.current_a, 1),
        "power_kw": round((req.voltage_v * abs(req.current_a)) / 1000.0, 2),
        "health_note": health_note,
    }
