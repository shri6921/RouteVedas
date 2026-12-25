"""Validate RouteVedas's ML energy predictor against real Nissan Leaf EV trips from IEEE VED.

Usage (from backend/):
    PYTHONPATH=. python scripts/validate_on_ved.py \
        --data-dir /path/to/ved_csvs \
        --static-xlsx /path/to/VED_Static_Data_PHEV&EV.xlsx \
        --out-dir app/ml/saved

Dataset citation:
    Oh, G., LeBlanc, D. J., & Peng, H. (2020). Vehicle Energy Dataset (VED),
    A Large-Scale Dataset for Vehicle Energy Consumption Research.
    IEEE Transactions on Intelligent Transportation Systems.
    https://github.com/gsoh/VED (Apache-2.0 License)
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import httpx
import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

LEAF_BATTERY_KWH = 24.0
BASELINE_RATE_KWH_PER_KM = 0.165
DEFAULT_TRAFFIC_DENSITY = 0.4
DEFAULT_EFFICIENCY_KM_PER_KWH = 6.0
MIN_TRIP_KM = 5.0
MIN_TRIP_MIN = 5.0
MAX_GAP_SEC = 30.0
MAX_SOC_INTEGRAL_DISAGREEMENT = 0.40
AC_THRESHOLD_KW = 0.1
HEATER_THRESHOLD_W = 100.0
ELEVATION_BATCH_SIZE = 100
OPEN_METEO_ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"


def _norm(name: str) -> str:
    return "".join(ch for ch in str(name).lower() if ch.isalnum())


def _find_col(columns: Sequence[str], candidates: Sequence[str]) -> Optional[str]:
    norm_map = {_norm(c): c for c in columns}
    for cand in candidates:
        nc = _norm(cand)
        if nc in norm_map:
            return norm_map[nc]
    for cand in candidates:
        nc = _norm(cand)
        for col_norm, col_orig in norm_map.items():
            if nc in col_norm:
                return col_orig
    return None


def load_ev_veh_ids(static_xlsx: Path) -> List[int]:
    df = pd.read_excel(static_xlsx)
    veh_col = _find_col(df.columns, ["VehId", "VehicleId", "vehicle_id"])
    eng_col = _find_col(df.columns, ["EngineType", "Engine Type", "Powertrain"])
    if not veh_col or not eng_col:
        raise ValueError(
            f"Could not find VehId/EngineType columns in {static_xlsx}. Found: {list(df.columns)}"
        )
    eng_series = df[eng_col].astype(str).str.strip().str.upper()
    ev_mask = eng_series == "EV"
    veh_ids = sorted(int(v) for v in pd.to_numeric(df.loc[ev_mask, veh_col], errors="coerce").dropna().unique())
    return veh_ids


def load_ev_rows(data_dir: Path, ev_veh_ids: Sequence[int], chunksize: int = 50_000) -> Tuple[pd.DataFrame, Dict[str, Optional[str]]]:
    csv_files = sorted(data_dir.glob("VED_*_week.csv"))
    if not csv_files:
        csv_files = sorted(data_dir.glob("*.csv"))
    if not csv_files:
        raise FileNotFoundError(f"No VED weekly CSV files found in {data_dir}")

    ev_set = set(ev_veh_ids)
    kept_chunks: List[pd.DataFrame] = []
    col_map: Dict[str, Optional[str]] = {}

    for csv_path in csv_files:
        header_df = pd.read_csv(csv_path, nrows=0)
        cols = list(header_df.columns)
        c_veh = _find_col(cols, ["VehId"])
        c_trip = _find_col(cols, ["Trip"])
        c_ts = _find_col(cols, ["Timestamp(ms)", "Timestamp"])
        c_speed = _find_col(cols, ["Vehicle Speed[km/h]", "VehicleSpeed"])
        c_lat = _find_col(cols, ["Latitude[deg]", "Latitude"])
        c_lon = _find_col(cols, ["Longitude[deg]", "Longitude"])
        c_temp = _find_col(cols, ["Outside Air Temperature[DegC]", "OutsideAirTemperature"])
        c_curr = _find_col(cols, ["HV Battery Current[A]", "HVBatteryCurrent"])
        c_volt = _find_col(cols, ["HV Battery Voltage[V]", "HVBatteryVoltage"])
        c_soc = _find_col(cols, ["HV Battery SOC[%]", "HVBatterySOC"])
        c_ac_kw = _find_col(cols, ["Air Conditioning Power[kW]"])
        c_ac_w = _find_col(cols, ["Air Conditioning Power[Watts]"])
        c_heat_w = _find_col(cols, ["Heater Power[Watts]"])

        required = {"veh": c_veh, "trip": c_trip, "ts": c_ts, "speed": c_speed, "curr": c_curr, "volt": c_volt, "soc": c_soc}
        missing = [k for k, v in required.items() if v is None]
        if missing:
            raise ValueError(f"Missing required columns {missing} in {csv_path.name}. Found: {cols}")

        col_map = {
            "veh": c_veh,
            "trip": c_trip,
            "ts": c_ts,
            "speed": c_speed,
            "lat": c_lat,
            "lon": c_lon,
            "temp": c_temp,
            "curr": c_curr,
            "volt": c_volt,
            "soc": c_soc,
            "ac_kw": c_ac_kw,
            "ac_w": c_ac_w,
            "heat_w": c_heat_w,
        }
        usecols = [c for c in col_map.values() if c is not None]
        rename_map = {v: k for k, v in col_map.items() if v is not None}

        for chunk in pd.read_csv(csv_path, usecols=usecols, chunksize=chunksize, low_memory=False):
            veh_num = pd.to_numeric(chunk[c_veh], errors="coerce")
            sub = chunk.loc[veh_num.isin(ev_set)].rename(columns=rename_map)
            if not sub.empty:
                sub["source_file"] = csv_path.name
                kept_chunks.append(sub)

    if not kept_chunks:
        return pd.DataFrame(), col_map
    return pd.concat(kept_chunks, ignore_index=True), col_map


def _load_elevation_cache(cache_path: Path) -> Dict[str, float]:
    if cache_path.exists():
        try:
            data = json.loads(cache_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {str(k): float(v) for k, v in data.items()}
        except Exception:
            pass
    return {}


def _save_elevation_cache(cache_path: Path, cache: Dict[str, float]) -> None:
    try:
        cache_path.write_text(json.dumps(cache), encoding="utf-8")
    except Exception:
        pass


def fetch_elevation_gain_m(
    lats: np.ndarray,
    lons: np.ndarray,
    cache: Dict[str, float],
    network_ok: List[bool],
    stride: int = 5,
) -> float:
    """Compute positive elevation gain (m) along GPS track using Open-Meteo Elevation API."""
    if not network_ok[0] or len(lats) < 2 or len(lons) < 2:
        return 0.0

    # Subsample slightly to keep API requests compact while preserving hills
    idx = np.unique(np.append(np.arange(0, len(lats), max(1, stride)), len(lats) - 1))
    pts = [(round(float(lats[i]), 4), round(float(lons[i]), 4)) for i in idx if math.isfinite(lats[i]) and math.isfinite(lons[i])]
    if len(pts) < 2:
        return 0.0

    keys = [f"{la:.4f},{lo:.4f}" for la, lo in pts]
    missing_keys = [k for k in dict.fromkeys(keys) if k not in cache]

    if missing_keys:
        try:
            with httpx.Client(timeout=10.0) as client:
                for start in range(0, len(missing_keys), ELEVATION_BATCH_SIZE):
                    batch = missing_keys[start : start + ELEVATION_BATCH_SIZE]
                    b_lats = ",".join(k.split(",")[0] for k in batch)
                    b_lons = ",".join(k.split(",")[1] for k in batch)
                    resp = client.get(
                        OPEN_METEO_ELEVATION_URL,
                        params={"latitude": b_lats, "longitude": b_lons},
                    )
                    if resp.status_code != 200:
                        network_ok[0] = False
                        return 0.0
                    elevs = resp.json().get("elevation", [])
                    if len(elevs) != len(batch):
                        network_ok[0] = False
                        return 0.0
                    for k, e in zip(batch, elevs):
                        cache[k] = float(e) if e is not None else 0.0
                    if start + ELEVATION_BATCH_SIZE < len(missing_keys):
                        time.sleep(0.1)
        except Exception:
            network_ok[0] = False
            return 0.0

    elev_series = np.array([cache[k] for k in keys], dtype=float)
    diffs = np.diff(elev_series)
    return round(float(np.sum(diffs[diffs > 0])), 2)


def compute_metrics(actual: np.ndarray, pred: np.ndarray) -> Dict[str, Optional[float]]:
    if len(actual) == 0:
        return {"mae_kwh": None, "mape_pct": None, "r2": None}
    err = pred - actual
    mae = float(np.mean(np.abs(err)))
    denom = np.where(np.abs(actual) > 1e-6, np.abs(actual), np.nan)
    mape = float(np.nanmean(np.abs(err) / denom) * 100.0)
    ss_res = float(np.sum(err ** 2))
    ss_tot = float(np.sum((actual - np.mean(actual)) ** 2))
    r2 = float(1.0 - ss_res / ss_tot) if ss_tot > 1e-9 else None
    return {
        "mae_kwh": round(mae, 4),
        "mape_pct": round(mape, 2),
        "r2": round(r2, 4) if r2 is not None else None,
    }


def make_scatter_plot(actual: np.ndarray, pred: np.ndarray, baseline: np.ndarray, out_path: Path) -> None:
    fig, ax = plt.subplots(figsize=(6.5, 5.5), dpi=140)
    if len(actual) > 0:
        ax.scatter(actual, pred, alpha=0.75, s=36, color="#10b981", edgecolor="#064e3b", linewidth=0.6, label="RouteVedas ML (uncalibrated)")
        ax.scatter(actual, baseline, alpha=0.5, s=26, color="#3b82f6", marker="x", label="Baseline (0.165 kWh/km)")
        lo = float(min(actual.min(), pred.min(), baseline.min()))
        hi = float(max(actual.max(), pred.max(), baseline.max()))
        pad = max(0.2, (hi - lo) * 0.08)
        ax.plot([lo - pad, hi + pad], [lo - pad, hi + pad], "--", color="#94a3b8", linewidth=1.2, label="y = x (ideal)")
        ax.set_xlim(lo - pad, hi + pad)
        ax.set_ylim(lo - pad, hi + pad)
    ax.set_xlabel("Actual Trip Energy (kWh) — VED HV Battery Integral")
    ax.set_ylabel("Predicted Trip Energy (kWh)")
    ax.set_title("RouteVedas Real-Data Check (VED Nissan Leaf EVs)")
    ax.grid(True, alpha=0.25)
    ax.legend(fontsize=8)
    fig.tight_layout()
    fig.savefig(out_path)
    plt.close(fig)


def run_validation(data_dir: Path, static_xlsx: Path, out_dir: Path) -> Dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    # Import ml_service only after backend is on sys.path
    backend_root = Path(__file__).resolve().parent.parent
    if str(backend_root) not in sys.path:
        sys.path.insert(0, str(backend_root))
    from app.ml.models import ml_service  # noqa: E402

    ev_veh_ids = load_ev_veh_ids(static_xlsx)
    print(f"Pure EV VehIds from static file: {ev_veh_ids}")

    raw_df, _ = load_ev_rows(data_dir, ev_veh_ids)
    if raw_df.empty:
        raise RuntimeError(f"No rows matched EV VehIds {ev_veh_ids} in {data_dir}")

    for c in ["veh", "trip", "ts", "speed", "lat", "lon", "temp", "curr", "volt", "soc", "ac_kw", "ac_w", "heat_w"]:
        if c in raw_df.columns:
            raw_df[c] = pd.to_numeric(raw_df[c], errors="coerce")

    cache_path = out_dir / "ved_elevation_cache.json"
    elev_cache = _load_elevation_cache(cache_path)
    network_ok = [True]

    raw_trips: List[Dict[str, Any]] = []
    dropped_short = 0
    dropped_duration = 0
    dropped_gap = 0
    dropped_missing_electrical = 0

    for (veh_id, trip_id), grp in raw_df.groupby(["veh", "trip"], sort=True):
        g = grp.sort_values("ts").dropna(subset=["ts", "speed", "curr", "volt", "soc"])
        if len(g) < 5:
            dropped_missing_electrical += 1
            continue

        ts = g["ts"].to_numpy(dtype=float)
        dt_s = np.diff(ts) / 1000.0
        if len(dt_s) == 0 or np.any(dt_s < 0):
            dropped_gap += 1
            continue
        if float(np.max(dt_s)) > MAX_GAP_SEC:
            dropped_gap += 1
            continue

        duration_s = float(ts[-1] - ts[0]) / 1000.0
        if duration_s < MIN_TRIP_MIN * 60.0:
            dropped_duration += 1
            continue

        speed = g["speed"].to_numpy(dtype=float)
        # Trapezoidal speed integration: km/h -> km over dt_s seconds
        distance_km = float(np.sum(0.5 * (speed[:-1] + speed[1:]) * dt_s / 3600.0))
        if distance_km < MIN_TRIP_KM:
            dropped_short += 1
            continue

        avg_speed_kmh = float(distance_km / (duration_s / 3600.0))
        temp_c = float(g["temp"].dropna().mean()) if "temp" in g.columns and g["temp"].notna().any() else 22.0

        ac_on = False
        if "ac_kw" in g.columns and g["ac_kw"].notna().any() and float(g["ac_kw"].mean()) > AC_THRESHOLD_KW:
            ac_on = True
        elif "ac_w" in g.columns and g["ac_w"].notna().any() and float(g["ac_w"].mean()) > AC_THRESHOLD_KW * 1000.0:
            ac_on = True
        elif "heat_w" in g.columns and g["heat_w"].notna().any() and float(g["heat_w"].mean()) > HEATER_THRESHOLD_W:
            ac_on = True

        power_w = g["volt"].to_numpy(dtype=float) * g["curr"].to_numpy(dtype=float)
        integral_kwh = float(np.sum(0.5 * (power_w[:-1] + power_w[1:]) * dt_s / 3_600_000.0))
        soc_vals = g["soc"].to_numpy(dtype=float)
        soc_drop_pct = float(soc_vals[0] - soc_vals[-1])
        soc_kwh = soc_drop_pct / 100.0 * LEAF_BATTERY_KWH

        elev_gain_m = 0.0
        if "lat" in g.columns and "lon" in g.columns:
            lat_lon = g.dropna(subset=["lat", "lon"])
            if len(lat_lon) >= 2:
                elev_gain_m = fetch_elevation_gain_m(
                    lat_lon["lat"].to_numpy(dtype=float),
                    lat_lon["lon"].to_numpy(dtype=float),
                    elev_cache,
                    network_ok,
                )

        raw_trips.append(
            {
                "veh_id": int(veh_id),
                "trip_id": int(trip_id),
                "distance_km": round(distance_km, 3),
                "duration_min": round(duration_s / 60.0, 2),
                "avg_speed_kmh": round(avg_speed_kmh, 2),
                "temperature_c": round(temp_c, 2),
                "ac_on": bool(ac_on),
                "elevation_gain_m": round(elev_gain_m, 2),
                "raw_integral_kwh": integral_kwh,
                "soc_kwh": soc_kwh,
                "soc_drop_pct": round(soc_drop_pct, 2),
            }
        )

    _save_elevation_cache(cache_path, elev_cache)

    # Check current sign convention against SOC-based energy
    sign_flipped = False
    corr_raw: Optional[float] = None
    corr_final: Optional[float] = None
    if len(raw_trips) >= 2:
        ri = np.array([t["raw_integral_kwh"] for t in raw_trips], dtype=float)
        sk = np.array([t["soc_kwh"] for t in raw_trips], dtype=float)
        if np.std(ri) > 1e-9 and np.std(sk) > 1e-9:
            corr_raw = float(np.corrcoef(ri, sk)[0, 1])
            if corr_raw < 0:
                sign_flipped = True
                ri = -ri
            corr_final = float(np.corrcoef(ri, sk)[0, 1])
        elif float(np.mean(ri)) < 0 and float(np.mean(sk)) > 0:
            sign_flipped = True
            ri = -ri
    elif len(raw_trips) == 1:
        if raw_trips[0]["raw_integral_kwh"] < 0 and raw_trips[0]["soc_kwh"] > 0:
            sign_flipped = True

    valid_rows: List[Dict[str, Any]] = []
    dropped_disagreement = 0
    for t in raw_trips:
        actual_kwh = -t["raw_integral_kwh"] if sign_flipped else t["raw_integral_kwh"]
        soc_kwh = t["soc_kwh"]
        if actual_kwh <= 0.05 or soc_kwh <= 0.05:
            dropped_disagreement += 1
            continue
        rel_diff = abs(actual_kwh - soc_kwh) / max(actual_kwh, soc_kwh)
        if rel_diff > MAX_SOC_INTEGRAL_DISAGREEMENT:
            dropped_disagreement += 1
            continue

        pred_kwh = float(
            ml_service.predict_energy_kwh(
                distance_km=t["distance_km"],
                avg_speed_kmh=t["avg_speed_kmh"],
                traffic_density=DEFAULT_TRAFFIC_DENSITY,
                elevation_gain_m=t["elevation_gain_m"],
                temperature_c=t["temperature_c"],
                efficiency_km_per_kwh=DEFAULT_EFFICIENCY_KM_PER_KWH,
                ac_on=t["ac_on"],
            )
        )
        baseline_kwh = BASELINE_RATE_KWH_PER_KM * t["distance_km"]
        valid_rows.append(
            {
                "veh_id": t["veh_id"],
                "trip_id": t["trip_id"],
                "distance_km": t["distance_km"],
                "duration_min": t["duration_min"],
                "avg_speed_kmh": t["avg_speed_kmh"],
                "temperature_c": t["temperature_c"],
                "ac_on": t["ac_on"],
                "elevation_gain_m": t["elevation_gain_m"],
                "soc_drop_pct": t["soc_drop_pct"],
                "soc_kwh": round(soc_kwh, 4),
                "actual_kwh": round(actual_kwh, 4),
                "soc_integral_rel_diff_pct": round(rel_diff * 100.0, 2),
                "predicted_kwh": round(pred_kwh, 4),
                "baseline_kwh": round(baseline_kwh, 4),
            }
        )

    trips_df = pd.DataFrame(valid_rows)
    csv_out = out_dir / "validation_ved_trips.csv"
    trips_df.to_csv(csv_out, index=False)

    actual_arr = trips_df["actual_kwh"].to_numpy(dtype=float) if not trips_df.empty else np.array([])
    pred_arr = trips_df["predicted_kwh"].to_numpy(dtype=float) if not trips_df.empty else np.array([])
    base_arr = trips_df["baseline_kwh"].to_numpy(dtype=float) if not trips_df.empty else np.array([])

    model_uncal = compute_metrics(actual_arr, pred_arr)
    base_metrics = compute_metrics(actual_arr, base_arr)

    # Single scale factor calibration on random 50% split (seed 42)
    scale_factor: Optional[float] = None
    cal_metrics: Dict[str, Optional[float]] = {"mae_kwh": None, "mape_pct": None, "r2": None}
    holdout_uncal: Dict[str, Optional[float]] = {"mae_kwh": None, "mape_pct": None, "r2": None}
    n_cal_train = 0
    n_cal_test = 0
    if len(actual_arr) >= 2:
        rng = np.random.default_rng(42)
        perm = rng.permutation(len(actual_arr))
        mid = len(actual_arr) // 2
        tr_idx, te_idx = perm[:mid], perm[mid:]
        n_cal_train, n_cal_test = int(len(tr_idx)), int(len(te_idx))
        denom = float(np.sum(pred_arr[tr_idx] ** 2))
        if denom > 1e-9:
            scale_factor = float(np.sum(actual_arr[tr_idx] * pred_arr[tr_idx]) / denom)
            holdout_uncal = compute_metrics(actual_arr[te_idx], pred_arr[te_idx])
            cal_metrics = compute_metrics(actual_arr[te_idx], pred_arr[te_idx] * scale_factor)

    scatter_out = out_dir / "validation_ved_scatter.png"
    make_scatter_plot(actual_arr, pred_arr, base_arr, scatter_out)

    trip_count = int(len(valid_rows))
    vehicle_count = int(trips_df["veh_id"].nunique()) if not trips_df.empty else 0
    low_sample_warning = trip_count < 20

    notes = [
        f"traffic_density fixed at {DEFAULT_TRAFFIC_DENSITY} (VED has no live traffic flow).",
        f"efficiency_km_per_kwh fixed at {DEFAULT_EFFICIENCY_KM_PER_KWH} for all predictions.",
        "Validated on real data from 3 Nissan Leaf EVs (Michigan, 2017-18). Not a claim of accuracy for Indian vehicles.",
        "Elevation fetched via Open-Meteo Elevation API with local caching."
        if network_ok[0]
        else "Open-Meteo Elevation API unavailable during run; elevation_gain_m defaulted to 0.",
    ]
    if low_sample_warning:
        notes.append(f"Low sample warning: only {trip_count} valid trips remained after filtering (< 20).")

    result: Dict[str, Any] = {
        "available": True,
        "dataset": "Vehicle Energy Dataset (VED) — pure EVs (2013 Nissan Leaf, 24 kWh)",
        "dataset_citation": "Oh, G., LeBlanc, D. J., & Peng, H. (2020). Vehicle Energy Dataset (VED). IEEE Transactions on Intelligent Transportation Systems.",
        "dataset_url": "https://github.com/gsoh/VED",
        "license": "Apache-2.0",
        "trip_count": trip_count,
        "vehicle_count": vehicle_count,
        "low_sample_warning": low_sample_warning,
        "elevation_api_used": bool(network_ok[0]),
        "fixed_params": {
            "traffic_density": DEFAULT_TRAFFIC_DENSITY,
            "efficiency_km_per_kwh": DEFAULT_EFFICIENCY_KM_PER_KWH,
            "baseline_kwh_per_km": BASELINE_RATE_KWH_PER_KM,
            "leaf_battery_kwh": LEAF_BATTERY_KWH,
        },
        "sanity_check": {
            "sign_flipped": sign_flipped,
            "integral_vs_soc_corr_raw": round(corr_raw, 4) if corr_raw is not None else None,
            "integral_vs_soc_corr_final": round(corr_final, 4) if corr_final is not None else None,
            "dropped_missing_electrical": dropped_missing_electrical,
            "dropped_gap_gt_30s": dropped_gap,
            "dropped_duration_lt_5min": dropped_duration,
            "dropped_distance_lt_5km": dropped_short,
            "dropped_soc_integral_disagreement_gt_40pct": dropped_disagreement,
        },
        "uncalibrated": model_uncal,
        "baseline": base_metrics,
        "calibrated": {
            "scale_factor": round(scale_factor, 4) if scale_factor is not None else None,
            "train_trips": n_cal_train,
            "holdout_trips": n_cal_test,
            "holdout_uncalibrated": holdout_uncal,
            "holdout_calibrated": cal_metrics,
            "mae_kwh": cal_metrics["mae_kwh"],
            "mape_pct": cal_metrics["mape_pct"],
            "r2": cal_metrics["r2"],
        },
        "notes": notes,
        "artifacts": {
            "json": str(out_dir / "validation_ved.json"),
            "trips_csv": str(csv_out),
            "scatter_png": str(scatter_out),
        },
    }

    json_out = out_dir / "validation_ved.json"
    json_out.write_text(json.dumps(result, indent=2), encoding="utf-8")

    print("\n=== VED Real-Data Validation Summary ===")
    print(f"Vehicles: {vehicle_count} | Valid trips: {trip_count}")
    if low_sample_warning:
        print(f"WARNING: Fewer than 20 valid trips remained ({trip_count}). Interpret metrics cautiously.")
    print(f"Current sign flipped: {sign_flipped} | Corr(integral, SOC): {result['sanity_check']['integral_vs_soc_corr_final']}")
    print(f"Elevation API used: {network_ok[0]}")
    print(f"Model (uncalibrated): MAE={model_uncal['mae_kwh']} kWh | MAPE={model_uncal['mape_pct']}% | R2={model_uncal['r2']}")
    print(f"Baseline (0.165 kWh/km): MAE={base_metrics['mae_kwh']} kWh | MAPE={base_metrics['mape_pct']}% | R2={base_metrics['r2']}")
    print(f"Model (calibrated, scale={result['calibrated']['scale_factor']}): MAE={cal_metrics['mae_kwh']} kWh | MAPE={cal_metrics['mape_pct']}%")
    print(f"Saved: {json_out}, {csv_out}, {scatter_out}")
    return result


def main() -> None:
    default_out = Path(__file__).resolve().parent.parent / "app" / "ml" / "saved"
    parser = argparse.ArgumentParser(description="Validate RouteVedas ML energy model on real IEEE VED Nissan Leaf EV trips.")
    parser.add_argument("--data-dir", required=True, type=Path, help="Directory containing VED_*_week.csv files")
    parser.add_argument("--static-xlsx", required=True, type=Path, help="Path to VED_Static_Data_PHEV&EV.xlsx")
    parser.add_argument("--out-dir", default=default_out, type=Path, help="Output directory (default: backend/app/ml/saved)")
    args = parser.parse_args()
    run_validation(args.data_dir, args.static_xlsx, args.out_dir)


if __name__ == "__main__":
    main()
