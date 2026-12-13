import logging
import os
from datetime import datetime
from typing import Any, Dict, List
import httpx
from app.ml.models import ml_service
from app.services.routing import haversine_km

logger = logging.getLogger("stations")
OCM_API_KEY = os.getenv("OPENCHARGEMAP_API_KEY", "")

SIMULATED_STATIONS: List[Dict[str, Any]] = [
    {"id": "sim-1", "name": "Talegaon Fast Hub (Simulated)", "lat": 18.7376, "lon": 73.6756, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-2", "name": "Lonavala Food Mall (Simulated)", "lat": 18.7580, "lon": 73.4210, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-3", "name": "Khalapur Plaza (Simulated)", "lat": 18.8310, "lon": 73.2840, "total_ports": 4, "power_kw": 50.0},
    {"id": "sim-4", "name": "Panvel EV Grid (Simulated)", "lat": 18.9894, "lon": 73.1175, "total_ports": 5, "power_kw": 60.0},
    {"id": "sim-5", "name": "Chakan Highway Charger (Simulated)", "lat": 18.7606, "lon": 73.8636, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-6", "name": "Sangamner EV Hub (Simulated)", "lat": 19.5761, "lon": 74.2070, "total_ports": 4, "power_kw": 50.0},
    {"id": "sim-7", "name": "Sinnar Express Charger (Simulated)", "lat": 19.8450, "lon": 73.9980, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-8", "name": "Ahilyanagar EV Plaza (Simulated)", "lat": 19.0948, "lon": 74.7480, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-9", "name": "Chhatrapati Sambhajinagar Hub (Simulated)", "lat": 19.8762, "lon": 75.3433, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-10", "name": "Jalna Highway Fast Hub (Simulated)", "lat": 19.8410, "lon": 75.8864, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-11", "name": "Parbhani EV Grid (Simulated)", "lat": 19.2608, "lon": 76.7748, "total_ports": 4, "power_kw": 50.0},
    {"id": "sim-12", "name": "Nanded Bypass Charger (Simulated)", "lat": 19.1383, "lon": 77.3210, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-13", "name": "Satara Highway Hub (Simulated)", "lat": 17.6805, "lon": 74.0183, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-14", "name": "Karad EV Station (Simulated)", "lat": 17.2891, "lon": 74.1817, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-15", "name": "Kolhapur Superhub (Simulated)", "lat": 16.7050, "lon": 74.2433, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-16", "name": "Belagavi EV Plaza (Simulated)", "lat": 15.8497, "lon": 74.4977, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-17", "name": "Panaji Goa Fast Hub (Simulated)", "lat": 15.4909, "lon": 73.8278, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-18", "name": "Solapur NH65 Charger (Simulated)", "lat": 17.6599, "lon": 75.9064, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-19", "name": "Vapi Highway EV Hub (Simulated)", "lat": 20.3893, "lon": 72.9106, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-20", "name": "Surat Diamond EV Grid (Simulated)", "lat": 21.1702, "lon": 72.8311, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-21", "name": "Vadodara Express Charger (Simulated)", "lat": 22.3072, "lon": 73.1812, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-22", "name": "Udaipur Highway Hub (Simulated)", "lat": 24.5854, "lon": 73.7125, "total_ports": 4, "power_kw": 60.0},
    {"id": "sim-23", "name": "Jaipur EV Superhub (Simulated)", "lat": 26.9124, "lon": 75.7873, "total_ports": 6, "power_kw": 120.0},
    {"id": "sim-24", "name": "Bengaluru Electronic City Hub (Simulated)", "lat": 12.8452, "lon": 77.6602, "total_ports": 8, "power_kw": 150.0},
    {"id": "sim-25", "name": "Hyderabad ORR EV Grid (Simulated)", "lat": 17.3850, "lon": 78.4867, "total_ports": 6, "power_kw": 120.0},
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


def get_stations_along_route(geometry: List[List[float]], demo_scenario: str = "normal") -> List[Dict[str, Any]]:
    matched: List[Dict[str, Any]] = []
    hour = datetime.now().hour

    # Search OpenChargeMap along the WHOLE route (points every ~40 km, radius 25 km, deduplicated)
    source_list: List[Dict[str, Any]] = []
    seen_ids = set()
    api_error = False

    if geometry and OCM_API_KEY:
        sample_pts = _sample_route_points(geometry, step_km=40.0)
        try:
            with httpx.Client(timeout=5.0) as client:
                for pt in sample_pts[:10]:
                    resp = client.get(
                        "https://api.openchargemap.io/v3/poi/",
                        params={"latitude": pt[1], "longitude": pt[0], "distance": 25, "maxresults": 6, "compact": "true"},
                        headers={"X-API-Key": OCM_API_KEY},
                    )
                    logger.info("OCM lat=%.4f lon=%.4f status=%s", pt[1], pt[0], resp.status_code)
                    if resp.status_code != 200:
                        api_error = True
                        continue
                    items = resp.json() or []
                    logger.info("OCM results=%d", len(items))
                    for item in items:
                        sid = f"ocm-{item.get('ID')}"
                        if sid in seen_ids:
                            continue
                        seen_ids.add(sid)
                        addr = item.get("AddressInfo", {})
                        conns = item.get("Connections") or [{}]
                        kw = float(conns[0].get("PowerKW") or 50.0)
                        source_list.append(
                            {
                                "id": sid,
                                "name": addr.get("Title", "EV Charging Station"),
                                "lat": float(addr.get("Latitude", pt[1])),
                                "lon": float(addr.get("Longitude", pt[0])),
                                "total_ports": int(item.get("NumberOfPoints") or 4),
                                "power_kw": kw,
                                "status_note": "ok",
                            }
                        )
        except Exception as exc:
            logger.warning("OCM error: %s", exc)
            api_error = True

    # Merge OpenChargeMap stations with curated Indian highway stations
    source_list.extend(SIMULATED_STATIONS)

    for idx, stn in enumerate(source_list):
        if geometry:
            min_dist = min(haversine_km(stn["lat"], stn["lon"], pt[1], pt[0]) for pt in geometry[:: max(1, len(geometry) // 12)])
            if min_dist > 30.0:
                continue

        if demo_scenario == "busy_station":
            avail_ports = 0
            queue_len = 4 + (idx % 2)
            demand = 0.9
        else:
            avail_ports = max(1, stn["total_ports"] - (idx % 3) - 1)
            queue_len = 0 if avail_ports > 0 else 2
            demand = 0.45

        wait_min = ml_service.predict_wait_time_min(
            queue_length=queue_len,
            available_ports=avail_ports,
            hour_of_day=hour,
            historical_demand=demand,
            avg_charging_duration_min=30.0,
        )

        matched.append(
            {
                **stn,
                "available_ports": avail_ports,
                "queue_length": queue_len,
                "predicted_wait_min": wait_min,
                "is_simulated": True,
                "data_label": "Simulated Charging Station Telemetry",
            }
        )

    return matched
