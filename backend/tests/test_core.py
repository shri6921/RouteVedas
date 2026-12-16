from app.ml.data_generator import generate_energy_dataset, generate_wait_time_dataset
from app.ml.models import ml_service
from app.services.optimizer import optimize_routes


def test_data_generators():
    e_df = generate_energy_dataset(200)
    w_df = generate_wait_time_dataset(200)
    assert e_df.shape == (200, 6)
    assert w_df.shape == (200, 6)
    assert e_df.isna().sum().sum() == 0
    assert w_df.isna().sum().sum() == 0


def test_ml_beats_baseline():
    metrics = ml_service.get_evaluation_metrics()
    assert metrics["energy_model"]["rf_mae_kwh"] < metrics["energy_model"]["baseline_mae_kwh"]
    assert metrics["wait_time_model"]["rf_mae_min"] < metrics["wait_time_model"]["baseline_mae_min"]


def test_battery_feasibility_and_charging_stop():
    sample_routes = [
        {"distance_km": 150.0, "duration_min": 140.0, "geometry": [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]},
        {"distance_km": 160.0, "duration_min": 155.0, "geometry": [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]},
        {"distance_km": 145.0, "duration_min": 145.0, "geometry": [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]},
    ]
    res = optimize_routes(
        raw_routes=sample_routes,
        battery_pct=45.0,
        battery_capacity_kwh=60.0,
        efficiency_km_per_kwh=6.0,
        min_reserve_pct=15.0,
        temperature_c=28.0,
        demo_scenario="low_battery",
    )
    best = next(r for r in res["routes"] if r["is_recommended"])
    assert best["is_feasible"] is True
    assert len(best["charging_stops"]) >= 1
    assert best["arrival_battery_pct"] >= 15.0


def test_infeasible_route_when_no_stations():
    # Coordinates far from any curated/OCM station with low battery
    remote_routes = [{"distance_km": 350.0, "duration_min": 300.0, "geometry": [[0.0, 0.0], [1.0, 1.0]]}]
    res = optimize_routes(
        raw_routes=remote_routes,
        battery_pct=20.0,
        battery_capacity_kwh=40.0,
        efficiency_km_per_kwh=6.0,
        min_reserve_pct=15.0,
        temperature_c=28.0,
    )
    route = res["routes"][0]
    assert route["is_feasible"] is False
    assert route["is_recommended"] is False
    assert route["optimization_score"] == 0.0


def test_saved_models_and_predictions():
    from pathlib import Path
    saved_dir = Path(__file__).resolve().parent.parent / "app" / "ml" / "saved"
    assert (saved_dir / "energy_model.joblib").exists()
    assert (saved_dir / "wait_model.joblib").exists()
    assert ml_service.predict_energy_kwh(150.0, 60.0, 0.4, 250.0, 28.0, 6.0) > 0
    assert ml_service.predict_wait_time_min(2, 0, 18, 0.8, 30.0) >= 0


def test_pune_to_panaji_20pct_leg_feasibility():
    # Pune (18.52, 73.85) to Panaji (15.49, 73.82) ~450 km at 20% battery
    routes = [{"distance_km": 450.0, "duration_min": 480.0, "geometry": [[73.8567, 18.5204], [74.0183, 17.6805], [74.2433, 16.7050], [73.8278, 15.4909]]}]
    res = optimize_routes(routes, battery_pct=20.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0)
    r = res["routes"][0]
    for st in r["charging_stops"]:
        assert st["arrival_pct"] >= 15.0
    if r["is_feasible"]:
        assert r["arrival_battery_pct"] >= 15.0


def test_nanded_to_pune_80pct():
    routes = [{"distance_km": 270.0, "duration_min": 310.0, "geometry": [[77.3210, 19.1383], [75.3433, 19.8762], [73.8567, 18.5204]]}]
    res = optimize_routes(routes, battery_pct=80.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0)
    r = res["routes"][0]
    if r["is_feasible"]:
        assert r["arrival_battery_pct"] >= 15.0


def test_route_labels_match_metrics():
    geo = [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]
    routes = [
        {"distance_km": 155.0, "duration_min": 150.0, "geometry": geo},
        {"distance_km": 170.0, "duration_min": 200.0, "geometry": geo},
        {"distance_km": 147.0, "duration_min": 160.0, "geometry": geo},
    ]
    res = optimize_routes(routes, battery_pct=90.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0)
    rs = res["routes"]
    fastest = next(r for r in rs if r["name"] == "Fastest Route")
    efficient = next(r for r in rs if r["name"] == "Energy Efficient Route")
    assert fastest["total_time_min"] == min(r["total_time_min"] for r in rs)
    others = [r for r in rs if r is not fastest]
    assert efficient["predicted_energy_kwh"] == min(r["predicted_energy_kwh"] for r in others)
    assert len({r["name"] for r in rs}) == 3


def test_station_queues_vary():
    from app.services.stations import SIMULATED_STATIONS, _enrich_station
    waits = {_enrich_station(s, i, 18, "normal")["predicted_wait_min"] for i, s in enumerate(SIMULATED_STATIONS)}
    ports = {_enrich_station(s, i, 18, "normal")["available_ports"] for i, s in enumerate(SIMULATED_STATIONS)}
    assert len(waits) > 1 and len(ports) > 1


def test_empty_routes_handled_cleanly():
    res = optimize_routes([], battery_pct=80.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0)
    assert res["routes"] == []
    assert res["recommended_route_id"] == ""
