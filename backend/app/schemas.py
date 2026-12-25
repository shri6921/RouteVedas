from typing import List, Optional
from pydantic import BaseModel, Field


class RoutePlanRequest(BaseModel):
    origin: str = Field(..., min_length=2, json_schema_extra={"example": "Pune"})
    destination: str = Field(..., min_length=2, json_schema_extra={"example": "Mumbai"})
    battery_pct: float = Field(80.0, ge=1.0, le=100.0)
    battery_capacity_kwh: float = Field(60.0, gt=5.0, le=200.0)
    efficiency_km_per_kwh: float = Field(6.0, gt=1.0, le=15.0)
    min_reserve_pct: float = Field(15.0, ge=5.0, le=50.0)
    reserve_soc: Optional[float] = Field(None, ge=5.0, le=50.0)
    temperature_c: float = Field(28.0, ge=-10.0, le=55.0)
    traffic_mode: str = Field(default="live", description="Traffic mode: 'live' (real-time) or 'simulated'")
    traffic_level: str = Field(default="medium", description="Used when traffic_mode='simulated': low, medium, high")
    ac_on: bool = Field(default=False, description="Whether cabin AC/heater load is active (+8% energy)")
    excluded_station_ids: List[str] = Field(default_factory=list, description="Station IDs marked unavailable for replanning")
    demo_scenario: Optional[str] = Field(
        default="normal",
        description="One of: normal, low_battery, heavy_traffic, busy_station",
    )


class DirectionStepOut(BaseModel):
    instruction: str
    distance_km: float
    duration_min: float
    road_name: str = ""


class ChargingStationOut(BaseModel):
    id: str
    name: str
    labels: List[str] = []
    lat: float
    lon: float
    total_ports: int
    available_ports: int
    queue_length: int
    power_kw: float
    predicted_wait_min: float
    wait_std_min: Optional[float] = None
    wait_p10_min: Optional[float] = None
    wait_p90_min: Optional[float] = None
    route_km: Optional[float] = None
    arrival_pct: Optional[float] = None
    departure_pct: Optional[float] = None
    charge_time_min: Optional[float] = None
    detour_km: float = 0.0
    detour_min: float = 0.0
    selection_reason: str = ""
    rejected_reason: str = ""
    top_candidates: List[dict] = []
    is_simulated: bool = True
    data_label: str = "Simulated Charging Station Telemetry"


class RouteOptionOut(BaseModel):
    id: str
    name: str
    labels: List[str] = []
    distance_km: float
    drive_time_min: float
    base_drive_time_min: float = 0.0
    traffic_delay_min: float = 0.0
    traffic_density: float
    traffic_source: str = "Estimated Traffic"
    traffic_status: str = "estimated"
    traffic_reason: str = "Live data unavailable, using typical traffic for this time"
    traffic_last_updated: str = ""
    elevation_gain_m: float
    predicted_energy_kwh: float
    energy_std_kwh: Optional[float] = None
    energy_p10_kwh: Optional[float] = None
    energy_p90_kwh: Optional[float] = None
    energy_added_kwh: float = 0.0
    battery_used_pct: float
    arrival_battery_pct: float
    is_feasible: bool
    charging_stops: List[ChargingStationOut]
    nearby_stations: List[ChargingStationOut] = []
    directions: List[DirectionStepOut] = []
    charging_time_min: float
    waiting_time_min: float
    total_time_min: float
    optimization_score: float
    is_recommended: bool
    warnings: List[str]
    districts_passed: List[str] = []
    energy_breakdown: Optional[dict] = None
    recovery_suggestion: Optional[dict] = None
    soc_profile: List[dict] = []
    geometry: List[List[float]]
    physics: Optional[dict] = None
    temperature: Optional[dict] = None
    economics: Optional[dict] = None
    carbon: Optional[dict] = None


class RoutePlanResponse(BaseModel):
    origin: dict
    destination: dict
    available_range_km: float
    recommended_route_id: str
    optimization_objective: str = (
        "minimize total_time = drive_time + detour_time + charging_time + predicted_wait_time "
        "(subject to SOC >= min_reserve and station power constraints)"
    )
    traffic_source: str = "Estimated Traffic"
    traffic_status: str = "estimated"
    traffic_reason: str = "Live data unavailable, using typical traffic for this time"
    traffic_last_updated: str = ""
    live_temperature_c: float = 28.0
    explanation: List[str]
    routes: List[RouteOptionOut]
