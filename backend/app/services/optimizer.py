import os
import httpx
from datetime import datetime, timezone
from typing import Any, Dict, List
import math
from app.ml.models import ml_service
from app.services.routing import CURATED_CITIES, haversine_km
from app.services.stations import get_stations_along_route


def _project_station_km_and_detour(
    stn: Dict[str, Any], geometry: List[List[float]], total_km: float
) -> tuple[float, float]:
    if not geometry or len(geometry) < 2:
        return total_km * 0.5, 0.0
    best_idx = 0
    best_d = float("inf")
    for idx, pt in enumerate(geometry):
        d = haversine_km(stn["lat"], stn["lon"], pt[1], pt[0])
        if d < best_d:
            best_d = d
            best_idx = idx
    route_km = round((best_idx / (len(geometry) - 1)) * total_km, 1)
    # Round-trip detour estimate with 1.3 road winding factor
    detour_km = round(max(0.0, best_d * 2.0 * 1.3), 1)
    return route_km, detour_km


def _estimate_stop_cost(
    stn: Dict[str, Any],
    cur_km: float,
    cur_kwh: float,
    kwh_per_km: float,
    total_km: float,
    all_stations: List[Dict[str, Any]],
    battery_capacity_kwh: float,
    reserve_kwh: float,
) -> Dict[str, Any]:
    leg_kwh = (stn["route_km"] - cur_km) * kwh_per_km
    arr_kwh = cur_kwh - leg_kwh
    next_stops = [s["route_km"] for s in all_stations if s["route_km"] > stn["route_km"]]
    next_target_km = min(total_km, next_stops[0]) if next_stops else total_km
    need_next = (next_target_km - stn["route_km"]) * kwh_per_km + reserve_kwh
    target_kwh = battery_capacity_kwh if need_next > battery_capacity_kwh * 0.85 else battery_capacity_kwh * 0.85
    add_kwh = round(max(0.0, target_kwh - arr_kwh), 1)
    power_kw = max(float(stn.get("power_kw") or 50.0), 1.0)
    charge_min = round((add_kwh / (power_kw * 0.90)) * 60.0, 1)
    detour_km = float(stn.get("detour_km") or 0.0)
    detour_min = round((detour_km / 40.0) * 60.0, 1)
    wait_min = round(float(stn.get("predicted_wait_min") or 0.0), 1)
    total_overhead = round(detour_min + wait_min + charge_min, 1)
    return {
        "arr_kwh": arr_kwh,
        "add_kwh": add_kwh,
        "charge_min": charge_min,
        "detour_km": detour_km,
        "detour_min": detour_min,
        "wait_min": wait_min,
        "total_overhead_min": total_overhead,
    }


REGEN_EFFICIENCY = float(os.getenv("EV_REGEN_EFFICIENCY", "0.65"))


def _fetch_elevation_deltas(
    geometry: List[List[float]], n_segments: int, fallback_gain_m: float
) -> List[float]:
    """Sample real elevation points along route via Open-Meteo (free, 3s timeout) with safe fallback."""
    if geometry and len(geometry) >= n_segments + 1:
        try:
            idxs = [round(i * (len(geometry) - 1) / n_segments) for i in range(n_segments + 1)]
            lats = ",".join(f"{geometry[i][1]:.4f}" for i in idxs)
            lons = ",".join(f"{geometry[i][0]:.4f}" for i in idxs)
            resp = httpx.get(
                "https://api.open-meteo.com/v1/elevation",
                params={"latitude": lats, "longitude": lons},
                timeout=3.0,
            )
            if resp.status_code == 200:
                elevs = resp.json().get("elevation") or []
                if len(elevs) == n_segments + 1:
                    return [round(float(elevs[i + 1]) - float(elevs[i]), 1) for i in range(n_segments)]
        except Exception:
            pass
    raw_deltas = [math.sin((i / n_segments) * math.pi * 2.0 - 0.3) + 0.35 for i in range(n_segments)]
    pos_sum = sum(max(0.0, d) for d in raw_deltas) or 1.0
    scale = max(0.0, fallback_gain_m) / pos_sum
    return [round(d * scale, 1) for d in raw_deltas]


def _build_soc_profile(
    total_km: float,
    total_energy_kwh: float,
    elevation_gain_m: float,
    battery_pct: float,
    battery_capacity_kwh: float,
    stops: List[Dict[str, Any]],
    geometry: List[List[float]] | None = None,
    n_segments: int = 12,
) -> List[Dict[str, Any]]:
    """
    Compute segment-by-segment SOC curve factoring in distance, elevation change,
    and regenerative braking recovery on downhill segments.
    """
    if total_km <= 0.1 or battery_capacity_kwh <= 0:
        return [{"km": 0, "soc": round(battery_pct, 1), "elevation_delta_m": 0.0}]

    # Base energy per km excluding elevation net contribution
    # Standard EV physics: ~0.0045 kWh per meter of climb for a ~1700kg EV, ~65% regen on descent
    climb_factor = 0.0045
    regen_eff = REGEN_EFFICIENCY
    seg_km = total_km / n_segments

    elev_deltas = _fetch_elevation_deltas(geometry or [], n_segments, elevation_gain_m)

    net_elev_kwh = sum(
        (d * climb_factor if d > 0 else d * climb_factor * regen_eff)
        for d in elev_deltas
    )
    base_kwh_per_km = max(0.05, (total_energy_kwh - net_elev_kwh) / total_km)

    stops_by_seg: Dict[int, List[Dict[str, Any]]] = {}
    for st in stops:
        s_idx = min(n_segments, max(1, round((st.get("route_km", 0.0) / total_km) * n_segments)))
        stops_by_seg.setdefault(s_idx, []).append(st)

    cur_kwh = battery_capacity_kwh * (battery_pct / 100.0)
    points: List[Dict[str, Any]] = [
        {"km": 0, "soc": round((cur_kwh / battery_capacity_kwh) * 100.0, 1), "elevation_delta_m": 0.0}
    ]

    for i in range(1, n_segments + 1):
        d_elev = elev_deltas[i - 1]
        elev_cost = d_elev * climb_factor if d_elev > 0 else d_elev * climb_factor * regen_eff
        seg_kwh = max(0.0, seg_km * base_kwh_per_km + elev_cost)
        cur_kwh -= seg_kwh
        km_mark = round(i * seg_km, 1)
        soc_now = round(max(0.0, min(100.0, (cur_kwh / battery_capacity_kwh) * 100.0)), 1)
        points.append({"km": km_mark, "soc": soc_now, "elevation_delta_m": d_elev})

        if i in stops_by_seg:
            for st in stops_by_seg[i]:
                dep_pct = float(st.get("departure_pct") or 85.0)
                cur_kwh = battery_capacity_kwh * (dep_pct / 100.0)
                points.append({
                    "km": round(km_mark + 0.5, 1),
                    "soc": round(dep_pct, 1),
                    "elevation_delta_m": 0.0,
                    "station": st.get("name", ""),
                })

    return points


def _simulate_legs(
    total_km: float,
    total_energy_kwh: float,
    geometry: List[List[float]],
    stations: List[Dict[str, Any]],
    battery_pct: float,
    battery_capacity_kwh: float,
    min_reserve_pct: float,
) -> tuple[bool, List[Dict[str, Any]], List[Dict[str, Any]], float, float, float, float, List[str], Dict[str, Any] | None]:
    reserve_kwh = battery_capacity_kwh * (min_reserve_pct / 100.0)
    cur_kwh = battery_capacity_kwh * (battery_pct / 100.0)
    kwh_per_km = total_energy_kwh / max(total_km, 0.1)

    projected = []
    for s in stations:
        r_km, d_km = _project_station_km_and_detour(s, geometry, total_km)
        projected.append({**s, "route_km": r_km, "detour_km": d_km, "detour_min": round((d_km / 40.0) * 60.0, 1)})
    with_km = sorted(projected, key=lambda s: s["route_km"])

    cur_km = 0.0
    stops: List[Dict[str, Any]] = []
    charge_min = 0.0
    wait_min = 0.0
    energy_added = 0.0
    warnings: List[str] = []

    while True:
        rem_km = total_km - cur_km
        need_to_dest = rem_km * kwh_per_km
        if cur_kwh - need_to_dest >= reserve_kwh - 1e-6:
            cur_kwh -= need_to_dest
            return True, stops, with_km, round(charge_min, 1), round(wait_min, 1), round(energy_added, 1), round((cur_kwh / battery_capacity_kwh) * 100.0, 1), warnings, None

        max_leg_km = max(0.0, (cur_kwh - reserve_kwh) / kwh_per_km)
        reachable = [s for s in with_km if cur_km < s["route_km"] <= cur_km + max_leg_km]
        if not reachable:
            farthest_km = round(cur_km + max_leg_km, 1)
            gap_km = round(max(0.0, rem_km - max_leg_km), 1)
            nearest = min(with_km, key=lambda s: abs(s["route_km"] - cur_km), default=None)
            deficit_kwh = round(max(0.0, need_to_dest - max(0.0, cur_kwh - reserve_kwh)), 1)
            msg = f"Not feasible: farthest reachable {farthest_km} km, gap {gap_km} km (need +{deficit_kwh} kWh above {min_reserve_pct}% reserve)."
            recovery = {
                "farthest_km": farthest_km,
                "gap_km": gap_km,
                "min_charge_needed_kwh": deficit_kwh,
                "nearest_station_name": nearest["name"] if nearest else "No corridor station",
                "nearest_station_km": nearest["route_km"] if nearest else None,
                "nearest_station_kw": nearest["power_kw"] if nearest else None,
            }
            if nearest:
                msg += f" Nearest charger: {nearest['name']} at {nearest['route_km']} km ({nearest['power_kw']} kW)."
            warnings.append(msg)
            return False, stops, with_km, round(charge_min, 1), round(wait_min, 1), round(energy_added, 1), round(max(0.0, ((cur_kwh - need_to_dest) / battery_capacity_kwh) * 100.0), 1), warnings, recovery

        # Prefer non-busy stations (available_ports > 0) unless no non-busy reachable option exists
        non_busy = [s for s in reachable if int(s.get("available_ports", 0)) > 0]
        candidate_pool = non_busy if non_busy else reachable
        busy_fallback_used = len(non_busy) == 0

        scored_candidates = []
        for s in reachable:
            cost = _estimate_stop_cost(s, cur_km, cur_kwh, kwh_per_km, total_km, with_km, battery_capacity_kwh, reserve_kwh)
            is_busy = int(s.get("available_ports", 0)) == 0
            # Busy stations are ranked after non-busy options when alternatives exist
            busy_penalty = 1 if (is_busy and not busy_fallback_used) else 0
            scored_candidates.append((busy_penalty, cost["total_overhead_min"], -s["route_km"], s, cost))

        scored_candidates.sort(key=lambda item: (item[0], item[1], item[2]))
        _, _, _, chosen, cost = scored_candidates[0]

        arr_pct = round((cost["arr_kwh"] / battery_capacity_kwh) * 100.0, 1)
        cur_kwh = cost["arr_kwh"] + cost["add_kwh"]
        dep_pct = round((cur_kwh / battery_capacity_kwh) * 100.0, 1)
        reason = (
            f"Lowest total stop time: {cost['detour_min']}m detour + "
            f"{cost['wait_min']}m wait + {cost['charge_min']}m charge = "
            f"{cost['total_overhead_min']}m"
        )
        if busy_fallback_used:
            reason += " (no free ports nearby; least-bad busy station chosen)"

        top_candidates = []
        for idx_c, (b_pen, _, _, cand_s, cand_c) in enumerate(scored_candidates[:4]):
            avail = int(cand_s.get("available_ports", 0))
            total_p = int(cand_s.get("total_ports", 0))
            rej_reason = ""
            if idx_c > 0:
                if b_pen > 0 and avail == 0:
                    rej_reason = (
                        f"Rejected {cand_s.get('name', '')}: {cand_c['wait_min']} min predicted wait, "
                        f"{avail}/{total_p} ports free"
                    )
                else:
                    diff = round(cand_c["total_overhead_min"] - cost["total_overhead_min"], 1)
                    rej_reason = (
                        f"Rejected {cand_s.get('name', '')}: +{diff} min slower total stop "
                        f"({cand_c['wait_min']}m wait, {cand_c['detour_min']}m detour)"
                    )
            top_candidates.append({
                "id": cand_s.get("id", ""),
                "name": cand_s.get("name", ""),
                "power_kw": cand_s.get("power_kw", 50.0),
                "available_ports": avail,
                "total_ports": total_p,
                "detour_min": cand_c["detour_min"],
                "wait_min": cand_c["wait_min"],
                "charge_min": cand_c["charge_min"],
                "total_min": cand_c["total_overhead_min"],
                "selected": idx_c == 0,
                "rejected_reason": rej_reason,
            })

        first_rejected = next((c["rejected_reason"] for c in top_candidates if c.get("rejected_reason")), "")
        stops.append({
            **chosen,
            "arrival_pct": arr_pct,
            "departure_pct": dep_pct,
            "charge_time_min": cost["charge_min"],
            "detour_km": cost["detour_km"],
            "detour_min": cost["detour_min"],
            "selection_reason": reason,
            "rejected_reason": first_rejected,
            "top_candidates": top_candidates,
        })
        charge_min += cost["charge_min"] + cost["detour_min"]
        wait_min += cost["wait_min"]
        energy_added += cost["add_kwh"]
        cur_km = chosen["route_km"]


def _detect_districts(geometry: List[List[float]], total_km: float = 100.0) -> List[str]:
    if not geometry or len(geometry) < 2:
        return []
    # Tight proximity threshold scaled to trip length so short city trips
    # don't match every neighborhood within 35 km.
    if total_km <= 35.0:
        radius_km = 2.0
    elif total_km <= 120.0:
        radius_km = 6.0
    else:
        radius_km = 15.0

    step = max(1, len(geometry) // 40)
    sampled = geometry[::step]
    if sampled[-1] != geometry[-1]:
        sampled.append(geometry[-1])

    found: List[tuple[int, float, str]] = []
    seen = set()
    for city_val in CURATED_CITIES.values():
        short = city_val["name"].split(",")[0].strip()
        if short in seen:
            continue
        best_idx = -1
        best_d = float("inf")
        for idx, pt in enumerate(sampled):
            d = haversine_km(city_val["lat"], city_val["lon"], pt[1], pt[0])
            if d < best_d:
                best_d = d
                best_idx = idx
        if best_d <= radius_km and best_idx >= 0:
            found.append((best_idx, best_d, short))
            seen.add(short)

    # Sort along route progress, then prefer closest match per route band
    found.sort(key=lambda x: (x[0], x[1]))
    min_spacing_km = 1.5 if total_km <= 35.0 else (5.0 if total_km <= 120.0 else 18.0)
    picked: List[str] = []
    picked_coords: List[tuple[float, float]] = []
    coords_by_name = {v["name"].split(",")[0].strip(): (v["lat"], v["lon"]) for v in CURATED_CITIES.values()}
    for _, _, name in found:
        lat, lon = coords_by_name[name]
        if any(haversine_km(lat, lon, plat, plon) < min_spacing_km for plat, plon in picked_coords):
            continue
        picked.append(name)
        picked_coords.append((lat, lon))
        if len(picked) >= 8:
            break
    return picked


def optimize_routes(
    raw_routes: List[Dict[str, Any]],
    battery_pct: float,
    battery_capacity_kwh: float,
    efficiency_km_per_kwh: float,
    min_reserve_pct: float,
    temperature_c: float,
    traffic_mode: str = "live",
    traffic_level: str = "medium",
    ac_on: bool = False,
    demo_scenario: str = "normal",
    live_traffic_density: float | None = None,
    traffic_source: str = "Estimated Traffic",
    excluded_station_ids: List[str] | None = None,
) -> Dict[str, Any]:
    usable_energy_kwh = max(0.0, battery_capacity_kwh * ((battery_pct - min_reserve_pct) / 100.0))
    reserve_energy_kwh = battery_capacity_kwh * (min_reserve_pct / 100.0)
    available_range_km = round(usable_energy_kwh * efficiency_km_per_kwh, 1)

    use_live = traffic_mode == "live"
    ts_lower = (traffic_source or "").lower()
    is_tomtom_live = use_live and ("tomtom" in ts_lower) and ("fallback" not in ts_lower) and ("estimated" not in ts_lower)
    traffic_status = "live" if is_tomtom_live else "estimated"
    traffic_reason = (
        "TomTom live traffic request succeeded for this route."
        if is_tomtom_live
        else "Live data unavailable, using typical traffic for this time"
    )
    traffic_last_updated = datetime.now(timezone.utc).isoformat()
    base_live = live_traffic_density if use_live and live_traffic_density is not None else None
    t_offset = 0.0
    if not use_live:
        t_offset = -0.18 if traffic_level == "low" else (0.25 if traffic_level == "high" or demo_scenario == "heavy_traffic" else 0.0)

    profiles = [
        {"name": "Route A", "traffic_density": round(min(0.98, max(0.05, (base_live if base_live is not None else 0.55) + t_offset)), 2), "elevation_gain_m": 420.0},
        {"name": "Route B", "traffic_density": round(min(0.98, max(0.05, (base_live * 0.78 if base_live is not None else 0.30) + t_offset)), 2), "elevation_gain_m": 210.0},
        {"name": "Route C", "traffic_density": round(min(0.98, max(0.05, (base_live * 0.90 if base_live is not None else 0.45) + t_offset)), 2), "elevation_gain_m": 300.0},
    ]

    if not raw_routes:
        return {
            "available_range_km": available_range_km,
            "recommended_route_id": "",
            "traffic_source": traffic_source if use_live else f"Estimated ({traffic_level})",
        "traffic_status": traffic_status,
        "traffic_reason": traffic_reason,
        "traffic_last_updated": traffic_last_updated,
            "live_temperature_c": temperature_c,
            "explanation": ["No routable path found between origin and destination. Try selecting valid cities."],
            "routes": [],
        }

    raw_routes = list(raw_routes)

    evaluated: List[Dict[str, Any]] = []
    for idx, route in enumerate(raw_routes[:3]):
        prof = profiles[idx]
        dist_km = route["distance_km"]
        base_min = round(route["duration_min"], 1)

        if use_live and route.get("live_duration_min") is not None:
            drive_min = round(route["live_duration_min"], 1)
            delay_min = round(route.get("traffic_delay_min", max(0.0, drive_min - base_min)), 1)
        else:
            drive_min = round(base_min * (1.0 + 0.35 * prof["traffic_density"]), 1)
            delay_min = round(max(0.0, drive_min - base_min), 1)

        avg_speed = round(dist_km / max(drive_min / 60.0, 0.1), 1)
        elev_m = float(route.get("elevation_gain_m") or prof["elevation_gain_m"])

        energy_pred = ml_service.predict_energy_with_uncertainty(
            distance_km=dist_km,
            avg_speed_kmh=avg_speed,
            traffic_density=prof["traffic_density"],
            elevation_gain_m=elev_m,
            temperature_c=temperature_c,
            efficiency_km_per_kwh=efficiency_km_per_kwh,
            ac_on=ac_on,
        )
        energy_kwh = energy_pred["predicted_kwh"]
        base_prop_kwh = round(dist_km / max(efficiency_km_per_kwh, 1.0), 2)
        elev_kwh = round(max(0.0, elev_m * 0.0045), 2)
        thermal_kwh = round(base_prop_kwh * 0.08, 2) if ac_on else 0.0
        traffic_kwh = round(max(0.0, energy_kwh - base_prop_kwh - elev_kwh - thermal_kwh), 2)
        energy_breakdown = {
            "base_propulsion_kwh": base_prop_kwh,
            "elevation_kwh": elev_kwh,
            "traffic_penalty_kwh": traffic_kwh,
            "thermal_ac_kwh": thermal_kwh,
        }
        used_pct = round((energy_kwh / battery_capacity_kwh) * 100.0, 1)
        stations = get_stations_along_route(route["geometry"], demo_scenario=demo_scenario)
        if excluded_station_ids:
            stations = [s for s in stations if s["id"] not in excluded_station_ids]
        is_feasible, stops, nearby_with_km, charge_min, wait_min, energy_added_kwh, arrival_pct, warnings, recovery_info = _simulate_legs(
            total_km=dist_km,
            total_energy_kwh=energy_kwh,
            geometry=route["geometry"],
            stations=stations,
            battery_pct=battery_pct,
            battery_capacity_kwh=battery_capacity_kwh,
            min_reserve_pct=min_reserve_pct,
        )
        total_min = round(drive_min + charge_min + wait_min, 1)
        soc_profile = _build_soc_profile(
            total_km=dist_km,
            total_energy_kwh=energy_kwh,
            elevation_gain_m=elev_m,
            battery_pct=battery_pct,
            battery_capacity_kwh=battery_capacity_kwh,
            stops=stops,
            geometry=route["geometry"],
        )
        if soc_profile:
            soc_profile[-1]["soc"] = arrival_pct

        evaluated.append(
            {
                "id": f"route-{idx + 1}",
                "name": prof["name"],
                "labels": [],
                "distance_km": dist_km,
                "drive_time_min": drive_min,
                "base_drive_time_min": base_min,
                "traffic_delay_min": delay_min,
                "traffic_density": prof["traffic_density"],
                "traffic_source": traffic_source if use_live else f"Estimated ({traffic_level})",
                "traffic_status": traffic_status,
                "traffic_reason": traffic_reason,
                "traffic_last_updated": traffic_last_updated,
                "elevation_gain_m": elev_m,
                "predicted_energy_kwh": energy_kwh,
                "energy_std_kwh": energy_pred["std_kwh"],
                "energy_p10_kwh": energy_pred["p10_kwh"],
                "energy_p90_kwh": energy_pred["p90_kwh"],
                "energy_added_kwh": energy_added_kwh,
                "battery_used_pct": used_pct,
                "arrival_battery_pct": arrival_pct,
                "is_feasible": is_feasible,
                "charging_stops": stops,
                "nearby_stations": nearby_with_km[:20],
                "directions": route.get("directions", []),
                "charging_time_min": charge_min,
                "waiting_time_min": wait_min,
                "total_time_min": total_min,
                "optimization_score": 0.0,
                "is_recommended": False,
                "warnings": warnings or ["Feasible within safe battery reserve."],
                "districts_passed": _detect_districts(route["geometry"], dist_km),
                "energy_breakdown": energy_breakdown,
                "recovery_suggestion": recovery_info,
                "soc_profile": soc_profile,
                "geometry": route["geometry"],
            }
        )

    score_pool = [r for r in evaluated if r["is_feasible"]] or evaluated
    min_t = min(r["total_time_min"] for r in score_pool)
    max_t = max(r["total_time_min"] for r in score_pool)
    min_e = min(r["predicted_energy_kwh"] for r in score_pool)
    max_e = max(r["predicted_energy_kwh"] for r in score_pool)

    for r in evaluated:
        if not r["is_feasible"]:
            r["optimization_score"] = 0.0
            continue
        t_norm = 1.0 - ((r["total_time_min"] - min_t) / max(max_t - min_t, 1.0))
        e_norm = 1.0 - ((r["predicted_energy_kwh"] - min_e) / max(max_e - min_e, 1.0))
        stop_bonus = 1.0 if len(r["charging_stops"]) == 0 else 0.75
        r["optimization_score"] = round(55.0 + 40.0 * (0.45 * t_norm + 0.40 * e_norm + 0.15 * stop_bonus), 1)

    # Multi-label assignment: one feasible route can hold multiple labels!
    feasible_set = [r for r in evaluated if r["is_feasible"]]
    if feasible_set:
        fastest = min(feasible_set, key=lambda r: r["total_time_min"])
        fastest["labels"].append("Fastest")

        efficient = min(feasible_set, key=lambda r: r["predicted_energy_kwh"])
        efficient["labels"].append("Energy Efficient")

        balanced = max(feasible_set, key=lambda r: r["optimization_score"])
        balanced["labels"].append("Balanced")

    # Assign human-readable names reflecting primary label (keep routes distinct)
    for idx, r in enumerate(evaluated):
        if r["labels"]:
            r["name"] = " & ".join(r["labels"]) + " Route"
        elif not r["is_feasible"]:
            r["name"] = f"Route {idx + 1} (Not Feasible)"
        else:
            r["name"] = f"Alternative Route {idx + 1}"

    best = max(evaluated, key=lambda r: (r["is_feasible"], r["optimization_score"]))
    if best["is_feasible"]:
        best["is_recommended"] = True

    if not best["is_feasible"]:
        explanation = [
            f"Not feasible: '{best['name']}' requires {best['predicted_energy_kwh']} kWh, which drops battery to {best['arrival_battery_pct']}% (below {min_reserve_pct}% reserve).",
            "No reachable charging stations were found along this corridor to recover the energy deficit.",
        ]
    else:
        explanation = [
            f"Selected '{best['name']}' (Score: {best['optimization_score']}/100) — best balance of ETA and battery efficiency.",
            f"ML-predicted energy: {best['predicted_energy_kwh']} kWh ({best['battery_used_pct']}%), arriving with {best['arrival_battery_pct']}% SOC.",
            f"Traffic ({best['traffic_source']}): density {best['traffic_density']}, +{best['traffic_delay_min']} min delay, total trip {best['total_time_min']} min.",
        ]
        if best["charging_stops"]:
            explanation.append(
                f"Charging required: added {best['energy_added_kwh']} kWh across {len(best['charging_stops'])} stop(s) (+{best['charging_time_min']} min charge/detour, +{best['waiting_time_min']} min predicted wait)."
            )
        else:
            explanation.append(f"No charging stop required ({len(best['nearby_stations'])} stations visible along corridor).")
    if len(evaluated) < 3:
        explanation.append(
            f"The routing provider returned {len(evaluated)} real route{'s' if len(evaluated) != 1 else ''}; no synthetic alternatives were added."
        )

    return {
        "available_range_km": available_range_km,
        "recommended_route_id": best["id"],
        "optimization_objective": (
            "minimize total_time = drive_time + detour_time + charging_time + predicted_wait_time "
            "(subject to SOC >= min_reserve and station power constraints)"
        ),
        "traffic_source": traffic_source if use_live else f"Estimated ({traffic_level})",
        "traffic_status": traffic_status,
        "traffic_reason": traffic_reason,
        "traffic_last_updated": traffic_last_updated,
        "live_temperature_c": temperature_c,
        "explanation": explanation,
        "routes": evaluated,
    }
