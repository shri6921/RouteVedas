import math
import os
from typing import Any, Dict, List, Optional, Tuple
import httpx

ORS_API_KEY = os.getenv("OPENROUTESERVICE_API_KEY", "")
TOMTOM_API_KEY = os.getenv("TOMTOM_API_KEY", "")

CURATED_CITIES: Dict[str, Dict[str, Any]] = {
    "pune": {"name": "Pune, Maharashtra, India", "lat": 18.5204, "lon": 73.8567},
    "mumbai": {"name": "Mumbai, Maharashtra, India", "lat": 19.0760, "lon": 72.8777},
    "navi mumbai": {"name": "Navi Mumbai, Maharashtra, India", "lat": 19.0330, "lon": 73.0297},
    "thane": {"name": "Thane, Maharashtra, India", "lat": 19.2183, "lon": 72.9781},
    "lonavala": {"name": "Lonavala, Maharashtra, India", "lat": 18.7557, "lon": 73.4091},
    "nashik": {"name": "Nashik, Maharashtra, India", "lat": 19.9975, "lon": 73.7898},
    "nanded": {"name": "Nanded, Maharashtra, India", "lat": 19.1383, "lon": 77.3210},
    "nagpur": {"name": "Nagpur, Maharashtra, India", "lat": 21.1458, "lon": 79.0882},
    "aurangabad": {"name": "Chhatrapati Sambhajinagar (Aurangabad), Maharashtra, India", "lat": 19.8762, "lon": 75.3433},
    "kolhapur": {"name": "Kolhapur, Maharashtra, India", "lat": 16.7050, "lon": 74.2433},
    "solapur": {"name": "Solapur, Maharashtra, India", "lat": 17.6599, "lon": 75.9064},
    "satara": {"name": "Satara, Maharashtra, India", "lat": 17.6805, "lon": 74.0183},
    "sangli": {"name": "Sangli, Maharashtra, India", "lat": 16.8524, "lon": 74.5815},
    "jalgaon": {"name": "Jalgaon, Maharashtra, India", "lat": 21.0077, "lon": 75.5626},
    "amravati": {"name": "Amravati, Maharashtra, India", "lat": 20.9320, "lon": 77.7523},
    "akola": {"name": "Akola, Maharashtra, India", "lat": 20.7002, "lon": 77.0082},
    "latur": {"name": "Latur, Maharashtra, India", "lat": 18.4088, "lon": 76.5604},
    "ahmednagar": {"name": "Ahilyanagar (Ahmednagar), Maharashtra, India", "lat": 19.0948, "lon": 74.7480},
    "bengaluru": {"name": "Bengaluru, Karnataka, India", "lat": 12.9716, "lon": 77.5946},
    "mysuru": {"name": "Mysuru, Karnataka, India", "lat": 12.2958, "lon": 76.6394},
    "mangaluru": {"name": "Mangaluru, Karnataka, India", "lat": 12.9141, "lon": 74.8560},
    "hubballi": {"name": "Hubballi, Karnataka, India", "lat": 15.3647, "lon": 75.1240},
    "hyderabad": {"name": "Hyderabad, Telangana, India", "lat": 17.3850, "lon": 78.4867},
    "chennai": {"name": "Chennai, Tamil Nadu, India", "lat": 13.0827, "lon": 80.2707},
    "coimbatore": {"name": "Coimbatore, Tamil Nadu, India", "lat": 11.0168, "lon": 76.9558},
    "madurai": {"name": "Madurai, Tamil Nadu, India", "lat": 9.9252, "lon": 78.1198},
    "kochi": {"name": "Kochi, Kerala, India", "lat": 9.9312, "lon": 76.2673},
    "thiruvananthapuram": {"name": "Thiruvananthapuram, Kerala, India", "lat": 8.5241, "lon": 76.9366},
    "ahmedabad": {"name": "Ahmedabad, Gujarat, India", "lat": 23.0225, "lon": 72.5714},
    "surat": {"name": "Surat, Gujarat, India", "lat": 21.1702, "lon": 72.8311},
    "vadodara": {"name": "Vadodara, Gujarat, India", "lat": 22.3072, "lon": 73.1812},
    "rajkot": {"name": "Rajkot, Gujarat, India", "lat": 22.3039, "lon": 70.8022},
    "jaipur": {"name": "Jaipur, Rajasthan, India", "lat": 26.9124, "lon": 75.7873},
    "udaipur": {"name": "Udaipur, Rajasthan, India", "lat": 24.5854, "lon": 73.7125},
    "indore": {"name": "Indore, Madhya Pradesh, India", "lat": 22.7196, "lon": 75.8577},
    "bhopal": {"name": "Bhopal, Madhya Pradesh, India", "lat": 23.2599, "lon": 77.4126},
    "delhi": {"name": "New Delhi, India", "lat": 28.6139, "lon": 77.2090},
    "lucknow": {"name": "Lucknow, Uttar Pradesh, India", "lat": 26.8467, "lon": 80.9462},
    "varanasi": {"name": "Varanasi, Uttar Pradesh, India", "lat": 25.3176, "lon": 82.9739},
    "kolkata": {"name": "Kolkata, West Bengal, India", "lat": 22.5726, "lon": 88.3639},
    "patna": {"name": "Patna, Bihar, India", "lat": 25.5941, "lon": 85.1376},
    "bhubaneswar": {"name": "Bhubaneswar, Odisha, India", "lat": 20.2961, "lon": 85.8245},
    "chandigarh": {"name": "Chandigarh, India", "lat": 30.7333, "lon": 76.7794},
    "goa": {"name": "Panaji, Goa, India", "lat": 15.4909, "lon": 73.8278},
    "visakhapatnam": {"name": "Visakhapatnam, Andhra Pradesh, India", "lat": 17.6868, "lon": 83.2185},
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


async def geocode_place(query: str) -> Optional[Dict[str, Any]]:
    key = query.strip().lower()
    if key in CURATED_CITIES:
        return CURATED_CITIES[key]
    for c_key, c_val in CURATED_CITIES.items():
        if c_key in key or key in c_val["name"].lower():
            return c_val

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get("https://photon.komoot.io/api/", params={"q": f"{query}, India", "limit": 1})
            if resp.status_code == 200:
                feats = resp.json().get("features", [])
                if feats:
                    coords = feats[0]["geometry"]["coordinates"]
                    return {"name": query, "lat": float(coords[1]), "lon": float(coords[0])}
    except Exception:
        pass

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={"q": f"{query}, India", "format": "json", "limit": 1},
                headers={"User-Agent": "EV-SmartRoute-AI-Hackathon/1.0"},
            )
            if resp.status_code == 200:
                data = resp.json()
                if data:
                    return {"name": data[0].get("display_name", query), "lat": float(data[0]["lat"]), "lon": float(data[0]["lon"])}
    except Exception:
        pass
    return None


async def suggest_places(query: str, limit: int = 6) -> List[Dict[str, Any]]:
    q = query.strip().lower()
    if len(q) < 2:
        return []
    results: List[Dict[str, Any]] = []
    seen = set()
    for key, val in CURATED_CITIES.items():
        if q in key or q in val["name"].lower():
            if val["name"] not in seen:
                results.append(val)
                seen.add(val["name"])

    if len(results) < limit:
        try:
            async with httpx.AsyncClient(timeout=3.5) as client:
                resp = await client.get("https://photon.komoot.io/api/", params={"q": f"{query}, India", "limit": limit})
                if resp.status_code == 200:
                    for feat in resp.json().get("features", []):
                        props = feat.get("properties", {})
                        coords = feat["geometry"]["coordinates"]
                        name = ", ".join(filter(None, [props.get("name"), props.get("state"), props.get("country")]))
                        if name and name not in seen:
                            results.append({"name": name, "lat": float(coords[1]), "lon": float(coords[0])})
                            seen.add(name)
        except Exception:
            pass
    return results[:limit]


async def fetch_live_traffic_density(lat: float, lon: float) -> Tuple[Optional[float], str]:
    """Fetch live traffic density (0-1) from TomTom Traffic Flow API."""
    if not TOMTOM_API_KEY:
        return None, "Simulated"
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(
                "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json",
                params={"point": f"{lat},{lon}", "key": TOMTOM_API_KEY},
            )
            if resp.status_code == 200:
                flow = resp.json().get("flowSegmentData", {})
                cur = flow.get("currentSpeed")
                free = flow.get("freeFlowSpeed")
                if cur is not None and free and free > 0:
                    density = round(min(0.95, max(0.05, 1.0 - (cur / free))), 3)
                    return density, "TomTom Live Traffic API"
    except Exception:
        pass
    from datetime import datetime
    hr = datetime.now().hour
    is_peak = (8 <= hr <= 11) or (17 <= hr <= 21)
    return (0.72 if is_peak else 0.35), "SIMULATED (Time-of-Day)"


async def fetch_live_temperature(lat: float, lon: float) -> float:
    """Fetch live temperature (°C) from Open-Meteo (free, no API key needed)."""
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(
                "https://api.open-meteo.com/v1/forecast",
                params={"latitude": lat, "longitude": lon, "current": "temperature_2m"},
            )
            if resp.status_code == 200:
                temp = resp.json().get("current", {}).get("temperature_2m")
                if temp is not None:
                    return float(temp)
    except Exception:
        pass
    return 28.0


async def fetch_alternative_routes(
    src_lat: float, src_lon: float, dst_lat: float, dst_lon: float
) -> Tuple[List[Dict[str, Any]], str]:
    # 1. Try OpenRouteService (real roads + elevation)
    if ORS_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    "https://api.openrouteservice.org/v2/directions/driving-car/geojson",
                    headers={"Authorization": ORS_API_KEY, "Content-Type": "application/json"},
                    json={
                        "coordinates": [[src_lon, src_lat], [dst_lon, dst_lat]],
                        "elevation": True,
                        "alternative_routes": {"target_count": 3, "share_factor": 0.6},
                    },
                )
                if resp.status_code == 200:
                    feats = resp.json().get("features", [])
                    if feats:
                        parsed = []
                        for f in feats[:3]:
                            props = f.get("properties", {}).get("summary", {})
                            coords = [[c[0], c[1]] for c in f["geometry"]["coordinates"]]
                            parsed.append(
                                {
                                    "distance_km": round(props.get("distance", 0) / 1000.0, 2),
                                    "duration_min": round(props.get("duration", 0) / 60.0, 1),
                                    "elevation_gain_m": round(props.get("ascent", 250.0), 1),
                                    "geometry": coords,
                                }
                            )
                        return parsed, "OpenRouteService Live API (with Elevation)"
        except Exception:
            pass

    # 2. Fallback to OSRM
    url = f"https://router.project-osrm.org/route/v1/driving/{src_lon},{src_lat};{dst_lon},{dst_lat}"
    params = {"alternatives": "true", "overview": "full", "geometries": "geojson"}
    try:
        async with httpx.AsyncClient(timeout=7.0) as client:
            resp = await client.get(url, params=params)
            if resp.status_code == 200:
                routes = resp.json().get("routes", [])
                if routes:
                    parsed = [
                        {
                            "distance_km": round(r["distance"] / 1000.0, 2),
                            "duration_min": round(r["duration"] / 60.0, 1),
                            "geometry": r["geometry"]["coordinates"],
                        }
                        for r in routes[:3]
                    ]
                    return parsed, "OSRM Live Routing API"
    except Exception:
        pass

    dist = max(haversine_km(src_lat, src_lon, dst_lat, dst_lon) * 1.22, 10.0)
    coords = [[src_lon, src_lat], [(src_lon + dst_lon) / 2, (src_lat + dst_lat) / 2], [dst_lon, dst_lat]]
    return [
        {"distance_km": round(dist, 2), "duration_min": round(dist / 65 * 60, 1), "geometry": coords},
        {"distance_km": round(dist * 1.08, 2), "duration_min": round(dist * 1.08 / 55 * 60, 1), "geometry": coords},
        {"distance_km": round(dist * 0.97, 2), "duration_min": round(dist * 0.97 / 58 * 60, 1), "geometry": coords},
    ], "Offline Fallback Routing"
