import asyncio
import math
import os
import re
from datetime import datetime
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
    "katraj": {"name": "Katraj, Pune, Maharashtra, India", "lat": 18.4529, "lon": 73.8652},
    "narhe": {"name": "Narhe, Pune, Maharashtra, India", "lat": 18.4486, "lon": 73.8258},
    "zeal college": {"name": "Zeal College of Engineering, Narhe, Pune", "lat": 18.4487, "lon": 73.8256},
    "dhayari": {"name": "Dhayari, Pune, Maharashtra, India", "lat": 18.4455, "lon": 73.8126},
    "swargate": {"name": "Swargate, Pune, Maharashtra, India", "lat": 18.5018, "lon": 73.8636},
    "shivajinagar": {"name": "Shivajinagar, Pune, Maharashtra, India", "lat": 18.5308, "lon": 73.8475},
    "kothrud": {"name": "Kothrud, Pune, Maharashtra, India", "lat": 18.5074, "lon": 73.8077},
    "hinjewadi": {"name": "Hinjewadi, Pune, Maharashtra, India", "lat": 18.5913, "lon": 73.7389},
    "wakad": {"name": "Wakad, Pune, Maharashtra, India", "lat": 18.5987, "lon": 73.7688},
    "baner": {"name": "Baner, Pune, Maharashtra, India", "lat": 18.5590, "lon": 73.7868},
    "viman nagar": {"name": "Viman Nagar, Pune, Maharashtra, India", "lat": 18.5679, "lon": 73.9143},
    "hadapsar": {"name": "Hadapsar, Pune, Maharashtra, India", "lat": 18.5089, "lon": 73.9259},
    "aundh": {"name": "Aundh, Pune, Maharashtra, India", "lat": 18.5580, "lon": 73.8075},
    "pimpri": {"name": "Pimpri-Chinchwad, Maharashtra, India", "lat": 18.6298, "lon": 73.7997},
    "bandra": {"name": "Bandra, Mumbai, Maharashtra, India", "lat": 19.0596, "lon": 72.8295},
    "andheri": {"name": "Andheri, Mumbai, Maharashtra, India", "lat": 19.1136, "lon": 72.8697},
    "dadar": {"name": "Dadar, Mumbai, Maharashtra, India", "lat": 19.0178, "lon": 72.8478},
    "powai": {"name": "Powai, Mumbai, Maharashtra, India", "lat": 19.1176, "lon": 72.9060},
    "vashi": {"name": "Vashi, Navi Mumbai, Maharashtra, India", "lat": 19.0745, "lon": 72.9978},
}

_COORD_RE = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$")
_GEO_CACHE: Dict[str, Dict[str, Any]] = {}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


async def geocode_place(query: str) -> Optional[Dict[str, Any]]:
    m = _COORD_RE.match(query)
    if m:
        lat, lon = float(m.group(1)), float(m.group(2))
        if -90 <= lat <= 90 and -180 <= lon <= 180:
            return {"name": f"Current Location ({lat:.4f}, {lon:.4f})", "lat": lat, "lon": lon}

    key = query.strip().lower()
    if key in _GEO_CACHE:
        return _GEO_CACHE[key]
    if key in CURATED_CITIES:
        return CURATED_CITIES[key]
    for c_key, c_val in CURATED_CITIES.items():
        if key == c_val["name"].lower() or c_key == key:
            return c_val

    # 1. TomTom Search API if key is configured
    if TOMTOM_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                resp = await client.get(
                    f"https://api.tomtom.com/search/2/geocode/{query}.json",
                    params={"key": TOMTOM_API_KEY, "limit": 1},
                )
                if resp.status_code == 200:
                    res = resp.json().get("results", [])
                    if res:
                        pos = res[0]["position"]
                        addr = res[0].get("address", {}).get("freeformAddress", query)
                        out = {"name": addr, "lat": float(pos["lat"]), "lon": float(pos["lon"])}
                        _GEO_CACHE[key] = out
                        return out
        except Exception:
            pass

    # 2. Esri World Geocoder (fast, reliable for colleges, landmarks, streets, POIs)
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates",
                params={"SingleLine": query, "f": "json", "maxLocations": 1, "location": "73.8567,18.5204"},
            )
            if resp.status_code == 200:
                cands = resp.json().get("candidates", [])
                if cands:
                    loc = cands[0]["location"]
                    out = {"name": cands[0].get("address", query), "lat": float(loc["y"]), "lon": float(loc["x"])}
                    _GEO_CACHE[key] = out
                    return out
    except Exception:
        pass

    # 3. Photon (OpenStreetMap)
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                "https://photon.komoot.io/api/",
                params={"q": query, "limit": 1, "lat": 19.076, "lon": 72.8777},
                headers={"User-Agent": "EV-SmartRoute-AI/1.1"},
            )
            if resp.status_code == 200:
                feats = resp.json().get("features", [])
                if feats:
                    props = feats[0].get("properties", {})
                    coords = feats[0]["geometry"]["coordinates"]
                    label = ", ".join(filter(None, [props.get("name"), props.get("street"), props.get("city"), props.get("state"), props.get("country")]))
                    out = {"name": label or query, "lat": float(coords[1]), "lon": float(coords[0])}
                    _GEO_CACHE[key] = out
                    return out
    except Exception:
        pass

    # 4. Nominatim fallback
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={"q": query, "format": "json", "limit": 1},
                headers={"User-Agent": "EV-SmartRoute-AI-App/1.1 (contact@evsmartroute.local)"},
            )
            if resp.status_code == 200:
                data = resp.json()
                if data:
                    out = {"name": data[0].get("display_name", query), "lat": float(data[0]["lat"]), "lon": float(data[0]["lon"])}
                    _GEO_CACHE[key] = out
                    return out
    except Exception:
        pass

    # 5. Open-Meteo Geocoding fallback
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": query, "count": 1, "language": "en", "format": "json"},
            )
            if resp.status_code == 200:
                res = resp.json().get("results", [])
                if res:
                    r0 = res[0]
                    label = ", ".join(filter(None, [r0.get("name"), r0.get("admin1"), r0.get("country")]))
                    out = {"name": label or query, "lat": float(r0["latitude"]), "lon": float(r0["longitude"])}
                    _GEO_CACHE[key] = out
                    return out
    except Exception:
        pass

    return None


async def _suggest_esri(client: httpx.AsyncClient, query: str, limit: int) -> List[Dict[str, Any]]:
    try:
        resp = await client.get(
            "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/suggest",
            params={"text": query, "f": "json", "maxSuggestions": limit, "location": "73.8567,18.5204"},
        )
        if resp.status_code == 200:
            return [{"name": s["text"]} for s in resp.json().get("suggestions", []) if s.get("text")]
    except Exception:
        pass
    return []


async def _suggest_photon(client: httpx.AsyncClient, query: str, limit: int) -> List[Dict[str, Any]]:
    try:
        resp = await client.get(
            "https://photon.komoot.io/api/",
            params={"q": query, "limit": limit, "lat": 18.5204, "lon": 73.8567},
            headers={"User-Agent": "EV-SmartRoute-AI/1.1"},
        )
        if resp.status_code == 200:
            out: List[Dict[str, Any]] = []
            for feat in resp.json().get("features", []):
                props = feat.get("properties", {})
                coords = feat["geometry"]["coordinates"]
                parts = [
                    props.get("name"),
                    props.get("street"),
                    props.get("district") or props.get("suburb"),
                    props.get("city") or props.get("town") or props.get("village"),
                    props.get("state"),
                ]
                name = ", ".join(dict.fromkeys(filter(None, parts)))
                if name:
                    item = {"name": name, "lat": float(coords[1]), "lon": float(coords[0])}
                    _GEO_CACHE[name.lower()] = item
                    out.append(item)
            return out
    except Exception:
        pass
    return []


async def _suggest_nominatim(client: httpx.AsyncClient, query: str, limit: int) -> List[Dict[str, Any]]:
    try:
        resp = await client.get(
            "https://nominatim.openstreetmap.org/search",
            params={"q": query, "format": "json", "limit": limit, "countrycodes": "in"},
            headers={"User-Agent": "EV-SmartRoute-AI-App/1.1 (contact@evsmartroute.local)"},
        )
        if resp.status_code == 200:
            out: List[Dict[str, Any]] = []
            for row in resp.json():
                name = row.get("display_name")
                if name:
                    short_name = ", ".join(name.split(",")[:4]).strip()
                    item = {"name": short_name, "lat": float(row["lat"]), "lon": float(row["lon"])}
                    _GEO_CACHE[short_name.lower()] = item
                    out.append(item)
            return out
    except Exception:
        pass
    return []


async def suggest_places(query: str, limit: int = 8) -> List[Dict[str, Any]]:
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

    async def _suggest_open_meteo(client: httpx.AsyncClient) -> List[Dict[str, Any]]:
        try:
            resp = await client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": query, "count": limit, "language": "en", "format": "json"},
            )
            if resp.status_code == 200:
                out: List[Dict[str, Any]] = []
                for r in resp.json().get("results", []):
                    name = ", ".join(filter(None, [r.get("name"), r.get("admin2"), r.get("admin1"), r.get("country")]))
                    if name:
                        item = {"name": name, "lat": float(r["latitude"]), "lon": float(r["longitude"])}
                        _GEO_CACHE[name.lower()] = item
                        out.append(item)
                return out
        except Exception:
            pass
        return []

    async with httpx.AsyncClient(timeout=8.0) as client:
        esri_res, photon_res, nom_res, om_res = await asyncio.gather(
            _suggest_esri(client, query, limit),
            _suggest_photon(client, query, limit),
            _suggest_nominatim(client, query, 5),
            _suggest_open_meteo(client),
        )

    for item in esri_res + photon_res + om_res + nom_res:
        norm = item["name"].strip().lower()
        if norm not in seen:
            results.append(item)
            seen.add(norm)
        if len(results) >= limit:
            break

    return results[:limit]


async def fetch_live_traffic_density(lat: float, lon: float) -> Tuple[Optional[float], str]:
    """Fetch live traffic density (0-1) from TomTom Traffic Flow API or time-of-day heuristic."""
    if TOMTOM_API_KEY:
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

    hr = datetime.now().hour
    is_peak = (8 <= hr <= 11) or (17 <= hr <= 21)
    return (0.68 if is_peak else 0.32), "Live Time-of-Day Congestion Model (Add TOMTOM_API_KEY for road sensors)"


async def fetch_route_live_traffic(
    src_lat: float, src_lon: float, dst_lat: float, dst_lon: float
) -> Tuple[Optional[float], str]:
    """Sample live traffic along origin, midpoint, and destination."""
    if not TOMTOM_API_KEY:
        return await fetch_live_traffic_density(src_lat, src_lon)

    mid_lat, mid_lon = (src_lat + dst_lat) / 2.0, (src_lon + dst_lon) / 2.0
    samples: List[float] = []
    source = "TomTom Live Traffic API"
    for pt_lat, pt_lon in [(src_lat, src_lon), (mid_lat, mid_lon), (dst_lat, dst_lon)]:
        d, src = await fetch_live_traffic_density(pt_lat, pt_lon)
        if d is not None and "TomTom" in src:
            samples.append(d)
    if samples:
        return round(sum(samples) / len(samples), 3), source
    return await fetch_live_traffic_density(src_lat, src_lon)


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


def _format_osrm_step(step: Dict[str, Any]) -> Dict[str, Any]:
    maneuver = step.get("maneuver", {})
    m_type = maneuver.get("type", "continue").replace("_", " ")
    modifier = maneuver.get("modifier", "")
    name = step.get("name") or "road"
    if m_type == "depart":
        instr = f"Start on {name}"
    elif m_type == "arrive":
        instr = "Arrive at destination"
    else:
        dir_str = f"{m_type} {modifier}".strip().capitalize()
        instr = f"{dir_str} onto {name}" if name != "road" else dir_str
    return {
        "instruction": instr,
        "distance_km": round(step.get("distance", 0) / 1000.0, 2),
        "duration_min": round(step.get("duration", 0) / 60.0, 1),
        "road_name": step.get("name") or "",
    }


async def fetch_alternative_routes(
    src_lat: float, src_lon: float, dst_lat: float, dst_lon: float
) -> Tuple[List[Dict[str, Any]], str]:
    if TOMTOM_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"https://api.tomtom.com/routing/1/calculateRoute/{src_lat},{src_lon}:{dst_lat},{dst_lon}/json",
                    params={
                        "key": TOMTOM_API_KEY,
                        "traffic": "true",
                        "maxAlternatives": 2,
                        "instructionsType": "text",
                        "routeRepresentation": "polyline",
                    },
                )
                if resp.status_code == 200:
                    routes = resp.json().get("routes", [])
                    if routes:
                        parsed = []
                        for r in routes[:3]:
                            summary = r.get("summary", {})
                            pts = r.get("legs", [{}])[0].get("points", [])
                            coords = [[p["longitude"], p["latitude"]] for p in pts]
                            instrs = r.get("guidance", {}).get("instructions", [])
                            steps = [
                                {
                                    "instruction": ins.get("message", "Continue"),
                                    "distance_km": round(ins.get("routeOffsetInMeters", 0) / 1000.0, 2),
                                    "duration_min": round(ins.get("travelTimeInSeconds", 0) / 60.0, 1),
                                    "road_name": ins.get("street", ""),
                                }
                                for ins in instrs[:30]
                            ]
                            base_sec = summary.get("noTrafficTravelTimeInSeconds") or summary.get("travelTimeInSeconds", 0)
                            live_sec = summary.get("travelTimeInSeconds", 0)
                            delay_sec = summary.get("trafficDelayInSeconds", max(0, live_sec - base_sec))
                            parsed.append(
                                {
                                    "distance_km": round(summary.get("lengthInMeters", 0) / 1000.0, 2),
                                    "duration_min": round(base_sec / 60.0, 1),
                                    "live_duration_min": round(live_sec / 60.0, 1),
                                    "traffic_delay_min": round(delay_sec / 60.0, 1),
                                    "elevation_gain_m": 250.0,
                                    "geometry": coords,
                                    "directions": steps,
                                }
                            )
                        return parsed, "TomTom Live Traffic Routing API"
        except Exception:
            pass

    if ORS_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    "https://api.openrouteservice.org/v2/directions/driving-car/geojson",
                    headers={"Authorization": ORS_API_KEY, "Content-Type": "application/json"},
                    json={
                        "coordinates": [[src_lon, src_lat], [dst_lon, dst_lat]],
                        "elevation": True,
                        "instructions": True,
                        "alternative_routes": {"target_count": 3, "share_factor": 0.6},
                    },
                )
                if resp.status_code == 200:
                    feats = resp.json().get("features", [])
                    if feats:
                        parsed = []
                        for f in feats[:3]:
                            props = f.get("properties", {}).get("summary", {})
                            segs = f.get("properties", {}).get("segments", [])
                            raw_steps = segs[0].get("steps", []) if segs else []
                            steps = [
                                {
                                    "instruction": st.get("instruction", "Continue"),
                                    "distance_km": round(st.get("distance", 0) / 1000.0, 2),
                                    "duration_min": round(st.get("duration", 0) / 60.0, 1),
                                    "road_name": st.get("name", ""),
                                }
                                for st in raw_steps[:35]
                            ]
                            coords = [[c[0], c[1]] for c in f["geometry"]["coordinates"]]
                            parsed.append(
                                {
                                    "distance_km": round(props.get("distance", 0) / 1000.0, 2),
                                    "duration_min": round(props.get("duration", 0) / 60.0, 1),
                                    "elevation_gain_m": round(props.get("ascent", 250.0), 1),
                                    "geometry": coords,
                                    "directions": steps,
                                }
                            )
                        return parsed, "OpenRouteService Live API (with Elevation)"
        except Exception:
            pass

    url = f"https://router.project-osrm.org/route/v1/driving/{src_lon},{src_lat};{dst_lon},{dst_lat}"
    params = {"alternatives": "true", "overview": "full", "geometries": "geojson", "steps": "true"}
    try:
        async with httpx.AsyncClient(timeout=7.0) as client:
            resp = await client.get(url, params=params)
            if resp.status_code == 200:
                routes = resp.json().get("routes", [])
                if routes:
                    parsed = []
                    for r in routes[:3]:
                        raw_steps = r.get("legs", [{}])[0].get("steps", [])
                        steps = [_format_osrm_step(st) for st in raw_steps[:35]]
                        parsed.append(
                            {
                                "distance_km": round(r["distance"] / 1000.0, 2),
                                "duration_min": round(r["duration"] / 60.0, 1),
                                "geometry": r["geometry"]["coordinates"],
                                "directions": steps,
                            }
                        )
                    return parsed, "OSRM Live Routing API"
    except Exception:
        pass

    dist = max(haversine_km(src_lat, src_lon, dst_lat, dst_lon) * 1.22, 10.0)
    coords = [[src_lon, src_lat], [(src_lon + dst_lon) / 2, (src_lat + dst_lat) / 2], [dst_lon, dst_lat]]
    fallback_steps = [
        {"instruction": "Head toward destination corridor", "distance_km": round(dist, 2), "duration_min": round(dist / 60 * 60, 1), "road_name": "Highway"},
        {"instruction": "Arrive at destination", "distance_km": 0.0, "duration_min": 0.0, "road_name": ""},
    ]
    return [
        {"distance_km": round(dist, 2), "duration_min": round(dist / 65 * 60, 1), "geometry": coords, "directions": fallback_steps},
        {"distance_km": round(dist * 1.08, 2), "duration_min": round(dist * 1.08 / 55 * 60, 1), "geometry": coords, "directions": fallback_steps},
        {"distance_km": round(dist * 0.97, 2), "duration_min": round(dist * 0.97 / 58 * 60, 1), "geometry": coords, "directions": fallback_steps},
    ], "Offline Fallback Routing"
