from app.ml.data_generator import generate_energy_dataset, generate_wait_time_dataset
from app.ml.models import ml_service
from app.services.optimizer import optimize_routes


def test_data_generators():
    e_df = generate_energy_dataset(200)
    w_df = generate_wait_time_dataset(200)
    assert e_df.shape == (200, 8)
    assert w_df.shape == (200, 7)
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
    fastest = next(r for r in rs if "Fastest" in r["labels"])
    efficient = next(r for r in rs if "Energy Efficient" in r["labels"])
    assert fastest["total_time_min"] == min(r["total_time_min"] for r in rs)
    assert efficient["predicted_energy_kwh"] == min(r["predicted_energy_kwh"] for r in rs)


def test_station_queues_vary():
    from app.services.stations import SIMULATED_STATIONS, _enrich_station
    waits = {_enrich_station(s, i, 18, "normal")["predicted_wait_min"] for i, s in enumerate(SIMULATED_STATIONS)}
    ports = {_enrich_station(s, i, 18, "normal")["available_ports"] for i, s in enumerate(SIMULATED_STATIONS)}
    assert len(waits) > 1 and len(ports) > 1


def test_empty_routes_handled_cleanly():
    res = optimize_routes([], battery_pct=80.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0)
    assert res["routes"] == []
    assert res["recommended_route_id"] == ""


def test_direct_trip_multi_label_and_soc_profile():
    geo = [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]
    routes = [
        {"distance_km": 150.0, "duration_min": 140.0, "geometry": geo},
        {"distance_km": 165.0, "duration_min": 170.0, "geometry": geo},
        {"distance_km": 155.0, "duration_min": 150.0, "geometry": geo},
    ]
    res = optimize_routes(routes, battery_pct=90.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0)
    assert len(res["routes"]) == 3
    best = next(r for r in res["routes"] if r["is_recommended"])
    assert best["is_feasible"] is True
    assert len(best["charging_stops"]) == 0
    assert len(best["soc_profile"]) >= 12
    # Route 1 is fastest AND lowest energy -> should hold multiple labels
    fastest = min(res["routes"], key=lambda r: r["total_time_min"])
    efficient = min(res["routes"], key=lambda r: r["predicted_energy_kwh"])
    assert "Fastest" in fastest["labels"]
    assert "Energy Efficient" in efficient["labels"]


def test_one_stop_trip_includes_wait_and_selection_reason():
    geo = [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]
    routes = [{"distance_km": 150.0, "duration_min": 140.0, "geometry": geo}]
    res = optimize_routes(routes, battery_pct=42.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0)
    r = res["routes"][0]
    assert r["is_feasible"] is True
    assert len(r["charging_stops"]) >= 1
    assert r["total_time_min"] == round(r["drive_time_min"] + r["charging_time_min"] + r["waiting_time_min"], 1)
    assert "Lowest total stop time" in r["charging_stops"][0]["selection_reason"]


def test_busy_charger_increases_wait_time():
    geo = [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]
    routes = [{"distance_km": 150.0, "duration_min": 140.0, "geometry": geo}]
    normal = optimize_routes(routes, battery_pct=42.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0, demo_scenario="normal")
    busy = optimize_routes(routes, battery_pct=42.0, battery_capacity_kwh=60.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0, demo_scenario="busy_station")
    assert busy["routes"][0]["waiting_time_min"] > normal["routes"][0]["waiting_time_min"]


def test_impossible_trip_returns_not_feasible_with_reason():
    remote_routes = [{"distance_km": 400.0, "duration_min": 360.0, "geometry": [[0.0, 0.0], [1.0, 1.0]]}]
    res = optimize_routes(remote_routes, battery_pct=15.0, battery_capacity_kwh=40.0, efficiency_km_per_kwh=6.0, min_reserve_pct=15.0, temperature_c=28.0)
    r = res["routes"][0]
    assert r["is_feasible"] is False
    assert "Not feasible" in r["warnings"][0]


def test_ml_three_baselines_robustness_and_ablation():
    metrics = ml_service.get_evaluation_metrics()
    em = metrics["energy_model"]
    assert "baselines" in em
    assert {"mean", "simple_physics", "full_physics"}.issubset(em["baselines"].keys())
    assert "generalization" in em
    assert "noise_robustness" in em
    assert "ablation" in em and len(em["ablation"]) == 4
    assert "validation_note" in metrics


def test_ml_prediction_uncertainty():
    e = ml_service.predict_energy_with_uncertainty(150.0, 60.0, 0.4, 250.0, 28.0, 6.0)
    assert e["predicted_kwh"] > 0
    assert e["std_kwh"] >= 0
    assert e["p10_kwh"] <= e["p90_kwh"]
    w = ml_service.predict_wait_with_uncertainty(1, 1, 18, 0.6, 30.0)
    assert w["predicted_wait_min"] >= 0
    assert w["std_min"] >= 0
    assert w["p10_min"] <= w["p90_min"]


def test_charger_selection_avoids_busy_station():
    from app.services.optimizer import _simulate_legs

    geo = [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]
    stations = [
        {
            "id": "busy-1",
            "name": "Hinjewadi Phase 2",
            "lat": 18.65,
            "lon": 73.6,
            "total_ports": 6,
            "available_ports": 0,
            "queue_length": 4,
            "power_kw": 120.0,
            "predicted_wait_min": 37.4,
            "is_simulated": True,
            "data_label": "Simulated",
        },
        {
            "id": "free-1",
            "name": "Lonavala Fast Hub",
            "lat": 18.75,
            "lon": 73.42,
            "total_ports": 6,
            "available_ports": 4,
            "queue_length": 0,
            "power_kw": 120.0,
            "predicted_wait_min": 3.3,
            "is_simulated": True,
            "data_label": "Simulated",
        },
    ]
    feasible, stops, *_ = _simulate_legs(
        total_km=150.0,
        total_energy_kwh=32.0,
        geometry=geo,
        stations=stations,
        battery_pct=45.0,
        battery_capacity_kwh=60.0,
        min_reserve_pct=15.0,
    )
    assert feasible is True
    assert len(stops) >= 1
    assert stops[0]["id"] == "free-1"
    assert "Rejected Hinjewadi Phase 2" in stops[0]["rejected_reason"]


def test_simulated_calibration_and_endpoints():
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    r_eval = client.get("/api/ml/evaluation")
    assert r_eval.status_code == 200
    assert "energy_model" in r_eval.json()

    r_cal = client.post("/api/ml/simulate-calibration", json={"n_samples": 20, "real_world_bias_pct": 0.08})
    assert r_cal.status_code == 200
    body = r_cal.json()
    assert body["label"] == "Simulated calibration demo / production path"
    assert body["calibrated_mae_kwh"] <= body["uncalibrated_mae_kwh"] + 0.5

    r_fb = client.get("/api/ml/feedback-summary")
    assert r_fb.status_code == 200
    assert "total_feedback_logs" in r_fb.json()


def test_demo_offline_cache_corridors():
    from app.services.demo_cache import get_cached_corridor, get_cached_routes

    assert get_cached_corridor("Pune", "Mumbai") is not None
    assert get_cached_corridor("Pune", "Surat") is not None
    routes, src = get_cached_routes("Pune", "Mumbai")
    assert len(routes) >= 1
    assert "Cached Fallback" in src


def test_ocpp_override_and_reservation_and_telemetry():
    from app.services.stations import update_ocpp_station_status, get_ocpp_overrides
    from app.db import create_reservation, list_reservations

    entry = update_ocpp_station_status("sim-2", available_ports=0, queue_length=5, status="Busy")
    assert entry["available_ports"] == 0
    assert "sim-2" in get_ocpp_overrides()

    from uuid import uuid4
    booking_id = f"RV-TEST-{uuid4().hex[:6]}"
    res = create_reservation(
        booking_id=booking_id,
        station_id="sim-2",
        station_name="Lonavala Food Mall",
        arrival_eta_min=62.5,
        power_kw=120.0,
        amount_inr=199,
    )
    assert res["status"] == "CONFIRMED_SIMULATED"
    assert any(r["booking_id"] == booking_id for r in list_reservations(limit=10))


def test_single_real_route_not_padded():
    geo = [[73.85, 18.52], [73.42, 18.75], [72.87, 19.07]]
    routes = [{"distance_km": 150.0, "duration_min": 140.0, "geometry": geo}]
    res = optimize_routes(
        routes,
        battery_pct=80.0,
        battery_capacity_kwh=60.0,
        efficiency_km_per_kwh=6.0,
        min_reserve_pct=15.0,
        temperature_c=28.0,
    )
    assert len(res["routes"]) == 1
    assert any("no synthetic alternatives were added" in line for line in res["explanation"])


def test_ml_real_validation_absent(monkeypatch):
    from pathlib import Path
    from fastapi.testclient import TestClient
    import app.main as main_mod

    orig_exists = Path.exists

    def fake_exists(self):
        if self.name == "validation_ved.json":
            return False
        return orig_exists(self)

    monkeypatch.setattr(Path, "exists", fake_exists)
    client = TestClient(main_mod.app)
    resp = client.get("/api/ml/real-validation")
    assert resp.status_code == 200
    assert resp.json() == {"available": False}


def test_ml_real_validation_present(tmp_path, monkeypatch):
    import json
    from pathlib import Path
    from fastapi.testclient import TestClient
    import app.main as main_mod

    sample = {
        "available": True,
        "trip_count": 24,
        "vehicle_count": 3,
        "uncalibrated": {"mae_kwh": 0.85, "mape_pct": 18.2, "r2": 0.62},
        "baseline": {"mae_kwh": 0.72, "mape_pct": 15.9, "r2": 0.69},
        "calibrated": {"scale_factor": 0.91, "mae_kwh": 0.61, "mape_pct": 12.4, "r2": 0.75},
    }
    fake_file = tmp_path / "validation_ved.json"
    fake_file.write_text(json.dumps(sample), encoding="utf-8")

    orig_exists = Path.exists
    orig_read_text = Path.read_text

    def fake_exists(self):
        if self.name == "validation_ved.json":
            return True
        return orig_exists(self)

    def fake_read_text(self, *args, **kwargs):
        if self.name == "validation_ved.json":
            return orig_read_text(fake_file, *args, **kwargs)
        return orig_read_text(self, *args, **kwargs)

    monkeypatch.setattr(Path, "exists", fake_exists)
    monkeypatch.setattr(Path, "read_text", fake_read_text)
    client = TestClient(main_mod.app)
    resp = client.get("/api/ml/real-validation")
    assert resp.status_code == 200
    body = resp.json()
    assert body["available"] is True
    assert body["trip_count"] == 24
    assert body["vehicle_count"] == 3
