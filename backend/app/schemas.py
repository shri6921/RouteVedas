from typing import List, Optional
from pydantic import BaseModel, Field


class RoutePlanRequest(BaseModel):
    origin: str = Field(..., min_length=2, example="Pune")
    destination: str = Field(..., min_length=2, example="Mumbai")
    battery_pct: float = Field(80.0, ge=1.0, le=100.0)
    battery_capacity_kwh: float = Field(60.0, gt=5.0, le=200.0)
    efficiency_km_per_kwh: float = Field(6.0, gt=1.0, le=15.0)
    min_reserve_pct: float = Field(15.0, ge=5.0, le=50.0)
    temperature_c: float = Field(28.0, ge=-10.0, le=55.0)
    traffic_level: str = Field(default="medium", description="Simulated traffic: low, medium, high")
    ac_on: bool = Field(default=False, description="Whether cabin AC/heater load is active (+8% energy)")
    excluded_station_ids: List[str] = Field(default_factory=list, description="Station IDs marked unavailable for replanning")
    demo_scenario: Optional[str] = Field(
        default="normal",
        description="One of: normal, low_battery, heavy_traffic, busy_station",
    )


class ChargingStationOut(BaseModel):
    id: str
    name: str
    lat: float
    lon: float
    total_ports: int
    available_ports: int
    queue_length: int
    power_kw: float
    predicted_wait_min: float
    route_km: Optional[float] = None
    arrival_pct: Optional[float] = None
    departure_pct: Optional[float] = None
    charge_time_min: Optional[float] = None
    is_simulated: bool = True
    data_label: str = "Simulated Charging Station Telemetry"


class RouteOptionOut(BaseModel):
    id: str
    name: str
    distance_km: float
    drive_time_min: float
    traffic_density: float
    elevation_gain_m: float
    predicted_energy_kwh: float
    energy_added_kwh: float = 0.0
    battery_used_pct: float
    arrival_battery_pct: float
    is_feasible: bool
    charging_stops: List[ChargingStationOut]
    charging_time_min: float
    waiting_time_min: float
    total_time_min: float
    optimization_score: float
    is_recommended: bool
    warnings: List[str]
    districts_passed: List[str] = []
    geometry: List[List[float]]


class RoutePlanResponse(BaseModel):
    origin: dict
    destination: dict
    available_range_km: float
    recommended_route_id: str
    explanation: List[str]
    routes: List[RouteOptionOut]
