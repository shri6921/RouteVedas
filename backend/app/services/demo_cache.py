"""
Documented offline fallback route snapshots for Judge Demo corridors.
Used ONLY when live external APIs (TomTom/OSRM/Open-Meteo/Nominatim) timeout or fail
so hackathon demos never crash on flaky Wi-Fi.
"""
from typing import Any, Dict, List, Optional, Tuple


CACHED_CORRIDORS: Dict[Tuple[str, str], Dict[str, Any]] = {
    ("pune", "mumbai"): {
        "origin": {"name": "Pune, Maharashtra (Cached)", "lat": 18.5204, "lon": 73.8567},
        "destination": {"name": "Mumbai, Maharashtra (Cached)", "lat": 19.0760, "lon": 72.8777},
        "routes": [
            {
                "distance_km": 152.4,
                "duration_min": 158.0,
                "elevation_gain_m": 420.0,
                "geometry": [
                    [73.8567, 18.5204],
                    [73.7389, 18.5913],
                    [73.6756, 18.7376],
                    [73.4210, 18.7580],
                    [73.2840, 18.8310],
                    [73.1175, 18.9894],
                    [72.8777, 19.0760],
                ],
                "directions": [
                    {"instruction": "Head northwest on Mumbai-Pune Expressway", "distance_km": 64.0, "duration_min": 65.0, "road_name": "Mumbai-Pune Expy"},
                    {"instruction": "Continue past Lonavala & Khalapur Toll Plaza", "distance_km": 46.0, "duration_min": 48.0, "road_name": "NH48"},
                    {"instruction": "Merge toward Panvel & Sion-Panvel Highway", "distance_km": 42.4, "duration_min": 45.0, "road_name": "Sion-Panvel Hwy"},
                ],
            },
            {
                "distance_km": 166.8,
                "duration_min": 176.0,
                "elevation_gain_m": 310.0,
                "geometry": [
                    [73.8567, 18.5204],
                    [73.6756, 18.7376],
                    [73.4210, 18.7580],
                    [73.1175, 18.9894],
                    [72.9781, 19.2183],
                    [72.8777, 19.0760],
                ],
                "directions": [
                    {"instruction": "Take Old Mumbai-Pune Highway (NH48)", "distance_km": 108.0, "duration_min": 115.0, "road_name": "NH48"},
                    {"instruction": "Follow Eastern Express Highway into Mumbai", "distance_km": 58.8, "duration_min": 61.0, "road_name": "Eastern Express Hwy"},
                ],
            },
        ],
    },
    ("mumbai", "surat"): {
        "origin": {"name": "Mumbai, Maharashtra (Cached)", "lat": 19.0760, "lon": 72.8777},
        "destination": {"name": "Surat, Gujarat (Cached)", "lat": 21.1702, "lon": 72.8311},
        "routes": [
            {
                "distance_km": 284.0,
                "duration_min": 310.0,
                "elevation_gain_m": 240.0,
                "geometry": [
                    [72.8777, 19.0760],
                    [72.9781, 19.2183],
                    [72.8500, 19.7000],
                    [72.9106, 20.3893],
                    [72.9200, 20.7500],
                    [72.8311, 21.1702],
                ],
                "directions": [
                    {"instruction": "Take Western Express Hwy north to NH48", "distance_km": 85.0, "duration_min": 95.0, "road_name": "NH48"},
                    {"instruction": "Continue past Vapi & Navsari toward Surat", "distance_km": 199.0, "duration_min": 215.0, "road_name": "NH48"},
                ],
            }
        ],
    },
    ("pune", "surat"): {
        "origin": {"name": "Pune, Maharashtra (Cached)", "lat": 18.5204, "lon": 73.8567},
        "destination": {"name": "Surat, Gujarat (Cached)", "lat": 21.1702, "lon": 72.8311},
        "routes": [
            {
                "distance_km": 418.0,
                "duration_min": 465.0,
                "elevation_gain_m": 520.0,
                "geometry": [
                    [73.8567, 18.5204],
                    [73.4210, 18.7580],
                    [73.1175, 18.9894],
                    [72.8777, 19.0760],
                    [72.9106, 20.3893],
                    [72.8311, 21.1702],
                ],
                "directions": [
                    {"instruction": "Drive Pune → Mumbai via Expressway", "distance_km": 152.0, "duration_min": 160.0, "road_name": "Mumbai-Pune Expy"},
                    {"instruction": "Continue Mumbai → Vapi → Surat via NH48", "distance_km": 266.0, "duration_min": 305.0, "road_name": "NH48"},
                ],
            }
        ],
    },
}


def _norm_city(name: str) -> str:
    return (name or "").strip().lower().split(",")[0].strip()


def get_cached_corridor(origin: str, destination: str) -> Optional[Dict[str, Any]]:
    o = _norm_city(origin)
    d = _norm_city(destination)
    return CACHED_CORRIDORS.get((o, d))


def get_cached_routes(origin: str, destination: str) -> Tuple[List[Dict[str, Any]], str]:
    c = get_cached_corridor(origin, destination)
    if not c:
        return [], "Unavailable"
    return list(c["routes"]), "Cached Fallback Data (Demo Offline Snapshot)"
