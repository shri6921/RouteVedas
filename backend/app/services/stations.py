from concurrent.futures import ThreadPoolExecutor
import logging
import zlib
import os
from datetime import datetime, timezone
from typing import Any, Dict, List
import httpx
from app.ml.models import ml_service
from app.services.routing import haversine_km

logger = logging.getLogger("stations")
OCM_API_KEY = os.getenv("OPENCHARGEMAP_API_KEY", "")

SIMULATED_STATIONS: List[Dict[str, Any]] = [
    {"id": "sim-1", "name": "Talegaon Fast Hub", "lat": 18.7376, "lon": 73.6756, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-2", "name": "Lonavala Food Mall", "lat": 18.7580, "lon": 73.4210, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-3", "name": "Khalapur Plaza", "lat": 18.8310, "lon": 73.2840, "total_ports": 4, "power_kw": 50.0},
    {"id": "sim-4", "name": "Panvel EV Grid", "lat": 18.9894, "lon": 73.1175, "total_ports": 5, "power_kw": 60.0},
    {"id": "sim-5", "name": "Chakan Highway Charger", "lat": 18.7606, "lon": 73.8636, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-6", "name": "Sangamner EV Hub", "lat": 19.5761, "lon": 74.2070, "total_ports": 4, "power_kw": 50.0},
    {"id": "sim-7", "name": "Sinnar Express Charger", "lat": 19.8450, "lon": 73.9980, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-8", "name": "Ahilyanagar EV Plaza", "lat": 19.0948, "lon": 74.7480, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-9", "name": "Chhatrapati Sambhajinagar Hub", "lat": 19.8762, "lon": 75.3433, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-10", "name": "Jalna Highway Fast Hub", "lat": 19.8410, "lon": 75.8864, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-11", "name": "Parbhani EV Grid", "lat": 19.2608, "lon": 76.7748, "total_ports": 4, "power_kw": 50.0},
    {"id": "sim-12", "name": "Nanded Bypass Charger", "lat": 19.1383, "lon": 77.3210, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-13", "name": "Satara Highway Hub", "lat": 17.6805, "lon": 74.0183, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-14", "name": "Karad EV Station", "lat": 17.2891, "lon": 74.1817, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-15", "name": "Kolhapur Superhub", "lat": 16.7050, "lon": 74.2433, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-16", "name": "Belagavi EV Plaza", "lat": 15.8497, "lon": 74.4977, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-17", "name": "Panaji Goa Fast Hub", "lat": 15.4909, "lon": 73.8278, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-18", "name": "Solapur NH65 Charger", "lat": 17.6599, "lon": 75.9064, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-19", "name": "Vapi Highway EV Hub", "lat": 20.3893, "lon": 72.9106, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-20", "name": "Surat Diamond EV Grid", "lat": 21.1702, "lon": 72.8311, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-21", "name": "Vadodara Express Charger", "lat": 22.3072, "lon": 73.1812, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-22", "name": "Udaipur Highway Hub", "lat": 24.5854, "lon": 73.7125, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-23", "name": "Jaipur EV Superhub", "lat": 26.9124, "lon": 75.7873, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-24", "name": "Bengaluru Electronic City Hub", "lat": 12.8452, "lon": 77.6602, "total_ports": 8, "power_kw": 150.0},
    {"id": "sim-25", "name": "Hyderabad ORR EV Grid", "lat": 17.3850, "lon": 78.4867, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-26", "name": "Bandra Kurla Complex EV Hub", "lat": 19.0653, "lon": 72.8680, "total_ports": 8, "power_kw": 150.0},
    {"id": "sim-27", "name": "Hinjewadi Phase 2 Fast Charger", "lat": 18.5913, "lon": 73.7389, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-28", "name": "Viman Nagar EV Plaza", "lat": 18.5679, "lon": 73.9143, "total_ports": 4, "power_kw": 60.0},
]


def _sample_route_points(geometry: List[List[float]], step_km: float = 40.0) -> List[List[float]]:
    if not geometry:
        return []
    pts = [geometry[0]]
    acc = 0.0
    for i in range(1, len(geometry)):
        d = haversine_km(geometry[i - 1][1], geometry[i - 1][0], geometry[i][1], geometry[i][0])
        acc += d
        if acc >= step_km:
            pts.append(geometry[i])
            acc = 0.0
    if pts[-1] != geometry[-1]:
        pts.append(geometry[-1])
    return pts



# Live in-memory OCPP 2.0.1 Digital Twin override store
OCPP_OVERRIDES: Dict[str, Dict[str, Any]] = {}


def update_ocpp_station_status(
    station_id: str,
    available_ports: int,
    queue_length: int = 0,
    status: str = "Available",
) -> Dict[str, Any]:
    entry = {
        "station_id": station_id,
        "available_ports": max(0, int(available_ports)),
        "queue_length": max(0, int(queue_length)),
        "status": status,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    OCPP_OVERRIDES[station_id] = entry
    return entry


def get_ocpp_overrides() -> Dict[str, Dict[str, Any]]:
    return dict(OCPP_OVERRIDES)

def _enrich_station(stn: Dict[str, Any], idx: int, hour: int, demo_scenario: str) -> Dict[str, Any]:
    h = zlib.crc32(f"{stn.get('id', idx)}-{hour}".encode()) % 100
    power_kw = float(stn.get("power_kw", 60.0))
    if demo_scenario == "busy_station":
        avail_ports = 0
        queue_len = 3 + ((idx + h) % 4)
        demand = round(0.75 + (h % 22) / 100.0, 2)
    else:
        # Deterministic per-station variation (stable id hash + hour) so stations differ realistically
        busy = h < 25 and 8 <= hour <= 21
        if busy:
            avail_ports = 0
            queue_len = 1 + (h % 4)
            demand = round(0.70 + (h % 25) / 100.0, 2)
        else:
            avail_ports = max(1, stn["total_ports"] - (h % 4))
            queue_len = 0
            demand = round(0.3 + (h % 40) / 100.0, 2)

    avg_dur = round(20.0 + (120.0 / max(power_kw, 40.0)) * 7.5 + (h % 8), 1)
    nearby_traffic = round(0.35 + (h % 45) / 100.0, 2)
    wait_min = ml_service.predict_wait_time_min(
        queue_length=queue_len,
        available_ports=avail_ports,
        hour_of_day=hour,
        historical_demand=demand,
        avg_charging_duration_min=avg_dur,
        nearby_traffic_density=nearby_traffic,
        station_power_kw=power_kw,
    )

    sid = str(stn.get("id", ""))
    ov = OCPP_OVERRIDES.get(sid)
    if ov:
        avail_ports = min(int(stn.get("total_ports", 4)), int(ov["available_ports"]))
        queue_len = int(ov["queue_length"])
        wait_min = ml_service.predict_wait_time_min(
            queue_length=queue_len,
            available_ports=avail_ports,
            hour_of_day=hour,
            historical_demand=demand,
            avg_charging_duration_min=avg_dur,
            nearby_traffic_density=nearby_traffic,
            station_power_kw=power_kw,
        )
    is_ocm = sid.startswith("ocm-")
    data_label = (
        "Digital Twin Live Update (OCPP 2.0.1 Sim)"
        if ov
        else ("OpenChargeMap Location + Simulated Queue" if is_ocm else "Simulated Charging Station Telemetry")
    )
    return {
        **stn,
        "available_ports": avail_ports,
        "queue_length": queue_len,
        "predicted_wait_min": wait_min,
        "is_simulated": not is_ocm,
        "data_label": data_label,
    }


def _fetch_ocm_points(client: httpx.Client, lat: float, lon: float, radius_km: int = 25, maxresults: int = 8) -> List[Dict[str, Any]]:
    headers = {"User-Agent": "EV-SmartRoute-AI-Hackathon/1.0"}
    if OCM_API_KEY:
        headers["X-API-Key"] = OCM_API_KEY
    resp = client.get(
        "https://api.openchargemap.io/v3/poi/",
        params={"latitude": lat, "longitude": lon, "distance": radius_km, "maxresults": maxresults, "compact": "true"},
        headers=headers,
    )
    if resp.status_code != 200:
        return []
    out: List[Dict[str, Any]] = []
    for item in resp.json() or []:
        addr = item.get("AddressInfo", {})
        conns = item.get("Connections") or [{}]
        kw = float(conns[0].get("PowerKW") or 50.0)
        out.append(
            {
                "id": f"ocm-{item.get('ID')}",
                "name": addr.get("Title", "EV Charging Station"),
                "lat": float(addr.get("Latitude", lat)),
                "lon": float(addr.get("Longitude", lon)),
                "total_ports": int(item.get("NumberOfPoints") or 4),
                "power_kw": kw,
            }
        )
    return out


def get_stations_along_route(geometry: List[List[float]], demo_scenario: str = "normal") -> List[Dict[str, Any]]:
    matched: List[Dict[str, Any]] = []
    hour = datetime.now().hour

    source_list: List[Dict[str, Any]] = []
    seen_ids = set()

    if geometry:
        sample_pts = _sample_route_points(geometry, step_km=40.0)
        try:
            with httpx.Client(timeout=4.5) as client:
                with ThreadPoolExecutor(max_workers=5) as pool:
                    futures = [
                        pool.submit(_fetch_ocm_points, client, pt[1], pt[0], 25, 6)
                        for pt in sample_pts[:10]
                    ]
                    for fut in futures:
                        try:
                            for stn in fut.result():
                                if stn["id"] not in seen_ids:
                                    seen_ids.add(stn["id"])
                                    source_list.append(stn)
                        except Exception as inner_exc:
                            logger.warning("OCM point fetch error: %s", inner_exc)
        except Exception as exc:
            logger.warning("OCM error: %s", exc)

    source_list.extend(SIMULATED_STATIONS)

    for idx, stn in enumerate(source_list):
        if geometry:
            min_dist = min(haversine_km(stn["lat"], stn["lon"], pt[1], pt[0]) for pt in geometry[:: max(1, len(geometry) // 12)])
            if min_dist > 30.0:
                continue
        matched.append(_enrich_station(stn, idx, hour, demo_scenario))

    return matched


def get_nearby_stations(lat: float, lon: float, radius_km: float = 20.0) -> List[Dict[str, Any]]:
    hour = datetime.now().hour
    source_list: List[Dict[str, Any]] = []
    seen_ids = set()

    try:
        with httpx.Client(timeout=4.5) as client:
            for stn in _fetch_ocm_points(client, lat, lon, radius_km=int(radius_km), maxresults=12):
                if stn["id"] not in seen_ids:
                    seen_ids.add(stn["id"])
                    source_list.append(stn)
    except Exception as exc:
        logger.warning("OCM nearby error: %s", exc)

    for stn in SIMULATED_STATIONS:
        if haversine_km(lat, lon, stn["lat"], stn["lon"]) <= radius_km and stn["id"] not in seen_ids:
            seen_ids.add(stn["id"])
            source_list.append(stn)

    return [_enrich_station(stn, idx, hour, "normal") for idx, stn in enumerate(source_list)]
