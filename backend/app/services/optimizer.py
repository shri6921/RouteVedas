from typing import Any, Dict, List
from app.ml.models import ml_service
from app.services.routing import CURATED_CITIES, haversine_km
from app.services.stations import get_stations_along_route


def _project_station_km(stn: Dict[str, Any], geometry: List[List[float]], total_km: float) -> float:
    if not geometry or len(geometry) < 2:
        return total_km * 0.5
    best_idx = 0
    best_d = float("inf")
    for idx, pt in enumerate(geometry):
        d = haversine_km(stn["lat"], stn["lon"], pt[1], pt[0])
        if d < best_d:
            best_d = d
            best_idx = idx
    return round((best_idx / (len(geometry) - 1)) * total_km, 1)


def _simulate_legs(
    total_km: float,
    total_energy_kwh: float,
    geometry: List[List[float]],
    stations: List[Dict[str, Any]],
    battery_pct: float,
    battery_capacity_kwh: float,
    min_reserve_pct: float,
) -> tuple[bool, List[Dict[str, Any]], List[Dict[str, Any]], float, float, float, float, List[str]]:
    reserve_kwh = battery_capacity_kwh * (min_reserve_pct / 100.0)
    cur_kwh = battery_capacity_kwh * (battery_pct / 100.0)
    kwh_per_km = total_energy_kwh / max(total_km, 0.1)

    with_km = sorted(
        [{**s, "route_km": _project_station_km(s, geometry, total_km)} for s in stations],
        key=lambda s: s["route_km"],
    )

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
            return True, stops, with_km, round(charge_min, 1), round(wait_min, 1), round(energy_added, 1), round((cur_kwh / battery_capacity_kwh) * 100.0, 1), warnings

        max_leg_km = max(0.0, (cur_kwh - reserve_kwh) / kwh_per_km)
        reachable = [s for s in with_km if cur_km < s["route_km"] <= cur_km + max_leg_km]
        if not reachable:
            farthest_km = round(cur_km + max_leg_km, 1)
            gap_km = round(max(0.0, rem_km - max_leg_km), 1)
            nearest = min(with_km, key=lambda s: abs(s["route_km"] - cur_km), default=None)
            msg = f"INFEASIBLE: farthest reachable {farthest_km} km, gap {gap_km} km."
            if nearest:
                msg += f" Nearest charger: {nearest['name']} at {nearest['route_km']} km."
            warnings.append(msg)
            return False, stops, with_km, round(charge_min, 1), round(wait_min, 1), round(energy_added, 1), round(max(0.0, ((cur_kwh - need_to_dest) / battery_capacity_kwh) * 100.0), 1), warnings

        # Pick furthest reachable station to minimize stops
        chosen = max(reachable, key=lambda s: (s["route_km"], -s["predicted_wait_min"]))
        leg_kwh = (chosen["route_km"] - cur_km) * kwh_per_km
        cur_kwh -= leg_kwh
        arr_pct = round((cur_kwh / battery_capacity_kwh) * 100.0, 1)

        # Charge to 85%, or up to 100% if a long gap ahead needs it
        next_stops = [s["route_km"] for s in with_km if s["route_km"] > chosen["route_km"]]
        next_target_km = min(total_km, next_stops[0]) if next_stops else total_km
        need_next = (next_target_km - chosen["route_km"]) * kwh_per_km + reserve_kwh
        target_kwh = battery_capacity_kwh if need_next > battery_capacity_kwh * 0.85 else battery_capacity_kwh * 0.85
        add_kwh = round(max(0.0, target_kwh - cur_kwh), 1)
        c_min = round((add_kwh / (max(float(chosen.get("power_kw") or 50.0), 1.0) * 0.90)) * 60.0, 1)
        cur_kwh += add_kwh
        dep_pct = round((cur_kwh / battery_capacity_kwh) * 100.0, 1)

        stops.append({**chosen, "arrival_pct": arr_pct, "departure_pct": dep_pct, "charge_time_min": c_min})
        charge_min += c_min
        wait_min += chosen["predicted_wait_min"]
        energy_added += add_kwh
        cur_km = chosen["route_km"]


def _detect_districts(geometry: List[List[float]]) -> List[str]:
    if not geometry:
        return []
    sampled = geometry[:: max(1, len(geometry) // 25)]
    found: List[tuple[int, str]] = []
    seen = set()
    for city_val in CURATED_CITIES.values():
        short = city_val["name"].split(",")[0]
        if short in seen:
            continue
        for idx, pt in enumerate(sampled):
            if haversine_km(city_val["lat"], city_val["lon"], pt[1], pt[0]) <= 35.0:
                found.append((idx, short))
                seen.add(short)
                break
    found.sort(key=lambda x: x[0])
    return [name for _, name in found]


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
    traffic_source: str = "Live Traffic",
    excluded_station_ids: List[str] | None = None,
) -> Dict[str, Any]:
    starting_energy_kwh = battery_capacity_kwh * (battery_pct / 100.0)
    reserve_energy_kwh = battery_capacity_kwh * (min_reserve_pct / 100.0)
    usable_energy_kwh = max(starting_energy_kwh - reserve_energy_kwh, 0.0)
    available_range_km = round(usable_energy_kwh * efficiency_km_per_kwh, 1)

    use_live = traffic_mode == "live" and demo_scenario != "heavy_traffic"
    base_live = live_traffic_density if (use_live and live_traffic_density is not None) else None
    t_offset = 0.0
    if not use_live:
        t_offset = -0.18 if traffic_level == "low" else (0.25 if traffic_level == "high" or demo_scenario == "heavy_traffic" else 0.0)

    profiles = [
        {"name": "Fastest Route", "traffic_density": round(min(0.98, max(0.05, (base_live if base_live is not None else 0.55) + t_offset)), 2), "elevation_gain_m": 420.0},
        {"name": "Energy Efficient Route", "traffic_density": round(min(0.98, max(0.05, (base_live * 0.78 if base_live is not None else 0.30) + t_offset)), 2), "elevation_gain_m": 210.0},
        {"name": "Balanced Route", "traffic_density": round(min(0.98, max(0.05, (base_live * 0.90 if base_live is not None else 0.45) + t_offset)), 2), "elevation_gain_m": 300.0},
    ]

    if not raw_routes:
        return {
            "available_range_km": available_range_km,
            "recommended_route_id": "",
            "traffic_source": traffic_source if use_live else f"Simulated ({traffic_level})",
            "live_temperature_c": temperature_c,
            "explanation": ["No routes were returned by the routing provider for this origin and destination."],
            "routes": [],
        }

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

        energy_kwh = ml_service.predict_energy_kwh(
            distance_km=dist_km,
            avg_speed_kmh=avg_speed,
            traffic_density=prof["traffic_density"],
            elevation_gain_m=elev_m,
            temperature_c=temperature_c,
            efficiency_km_per_kwh=efficiency_km_per_kwh,
        )
        if ac_on:
            energy_kwh = round(energy_kwh * 1.08, 2)
        used_pct = round((energy_kwh / battery_capacity_kwh) * 100.0, 1)
        stations = get_stations_along_route(route["geometry"], demo_scenario=demo_scenario)
        if excluded_station_ids:
            stations = [s for s in stations if s["id"] not in excluded_station_ids]
        is_feasible, stops, nearby_with_km, charge_min, wait_min, energy_added_kwh, arrival_pct, warnings = _simulate_legs(
            total_km=dist_km,
            total_energy_kwh=energy_kwh,
            geometry=route["geometry"],
            stations=stations,
            battery_pct=battery_pct,
            battery_capacity_kwh=battery_capacity_kwh,
            min_reserve_pct=min_reserve_pct,
        )
        total_min = round(drive_min + charge_min + wait_min, 1)

        evaluated.append(
            {
                "id": f"route-{idx + 1}",
                "name": prof["name"],
                "distance_km": dist_km,
                "drive_time_min": drive_min,
                "base_drive_time_min": base_min,
                "traffic_delay_min": delay_min,
                "traffic_density": prof["traffic_density"],
                "traffic_source": traffic_source if use_live else f"Simulated ({traffic_level})",
                "elevation_gain_m": elev_m,
                "predicted_energy_kwh": energy_kwh,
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
                "districts_passed": _detect_districts(route["geometry"]),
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

    # Label routes by what they actually achieve (not by their position in the list)
    feasible_set = [r for r in evaluated if r["is_feasible"]] or evaluated
    fastest = min(feasible_set, key=lambda r: r["total_time_min"])
    fastest["name"] = "Fastest Route"
    rest = [r for r in feasible_set if r is not fastest]
    if rest:
        efficient = min(rest, key=lambda r: r["predicted_energy_kwh"])
        efficient["name"] = "Energy Efficient Route"
        for r in rest:
            if r is not efficient:
                r["name"] = "Balanced Route"
    taken = {r["id"] for r in feasible_set}
    for r in evaluated:
        if r["id"] not in taken:
            r["name"] = f"Alternative Route {r['id'].split('-')[-1]}"

    best = max(evaluated, key=lambda r: (r["is_feasible"], r["optimization_score"]))
    if best["is_feasible"]:
        best["is_recommended"] = True

    if not best["is_feasible"]:
        explanation = [
            f"No feasible route found: '{best['name']}' requires {best['predicted_energy_kwh']} kWh, which drops battery to {best['arrival_battery_pct']}% (below {min_reserve_pct}% reserve).",
            "No reachable charging stations were found along this corridor to recover the energy deficit.",
        ]
    else:
        explanation = [
            f"Selected '{best['name']}' (Score: {best['optimization_score']}/100) — best balance of live ETA and battery efficiency.",
            f"ML-predicted energy: {best['predicted_energy_kwh']} kWh ({best['battery_used_pct']}%), arriving with {best['arrival_battery_pct']}% SOC.",
            f"Traffic ({best['traffic_source']}): density {best['traffic_density']}, +{best['traffic_delay_min']} min delay, total trip {best['total_time_min']} min.",
        ]
        if best["charging_stops"]:
            explanation.append(
                f"Charging required: added {best['energy_added_kwh']} kWh across {len(best['charging_stops'])} stop(s) (+{best['charging_time_min']} min charge, +{best['waiting_time_min']} min predicted wait)."
            )
        else:
            explanation.append(f"No charging stop required ({len(best['nearby_stations'])} stations visible along corridor).")

        others = [r for r in evaluated if r["id"] != best["id"]]
        if others:
            worst_e = max(others, key=lambda r: r["predicted_energy_kwh"])
            if worst_e["predicted_energy_kwh"] > best["predicted_energy_kwh"]:
                saved_kwh = round(worst_e["predicted_energy_kwh"] - best["predicted_energy_kwh"], 2)
                explanation.append(f"Saves {saved_kwh} kWh compared to '{worst_e['name']}'.")

    return {
        "available_range_km": available_range_km,
        "recommended_route_id": best["id"],
        "traffic_source": traffic_source if use_live else f"Simulated ({traffic_level})",
        "live_temperature_c": temperature_c,
        "explanation": explanation,
        "routes": evaluated,
    }
