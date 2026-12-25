# RouteVedas — AI EV Route & Charging Planner

Team RouteVedas · Smart Mobility Innovation Challenge 2026 (AIT Pune)
Team: Shrinath Shrimangale (Team Leader), Vaibhav Shrimangale, Sanchi Gaikwad, Samyak Bansod

Live demo: https://routevedas-1.onrender.com (free hosting: first load may take ~30–60 s while the server wakes up)
Backend health: https://routevedas.onrender.com/api/health
Real EV validation API: https://routevedas.onrender.com/api/ml/real-validation

## Problem
EV drivers plan trips around range anxiety, traffic and uncertain charger availability. RouteVedas plans a route that considers **distance, live traffic, charging-station availability and battery range**, and recommends the best of up to 3 real routes (no synthetic route cloning).

## How it works
1. Fetches up to 3 real routes (TomTom live traffic when a key is set, otherwise OSRM / OpenRouteService).
2. **ML model 1** (RandomForest) predicts trip energy (kWh) from distance, speed, traffic, elevation, temperature.
3. If the battery would drop below the reserve (default 15%), a charging stop is inserted automatically from stations along the corridor.
4. **ML model 2** (RandomForest) predicts the waiting time at each charger from queue length, free ports, hour and demand.
5. Routes are labelled by what they achieve (Fastest = least total time, Energy Efficient = least kWh, Balanced = the rest) and scored; the best feasible route is recommended with a plain-language explanation.

## Stack
React + TypeScript + Vite + Tailwind + Leaflet + Recharts · FastAPI · scikit-learn · SQLite (trip feedback) · TomTom, OSRM/OpenRouteService, Open-Meteo, OpenChargeMap.

## Key features
- **Multi-Stop Highway Planner** (`/api/plan-multistop`): chain waypoints (e.g., `Pune → Mumbai → Surat`) with automatic per-leg charging stops and a combined SOC curve.
- **OCPP 2.0.1 Webhook Simulator** (`/api/ocpp/webhook`): digital-twin port/queue override store (optional `X-OCPP-Token` header when `OCPP_WEBHOOK_TOKEN` is set) plus **Simulated Slot Reservations** (`/api/reservations`) and **BMS/OBD-II Telemetry Injector** (`/api/telemetry/inject`).
- **Prediction Uncertainty**: RandomForest tree-level spread (`± σ`, 10th–90th percentile) surfaced on route cards and API responses.
- **Normal Planner vs. RouteVedas Panel**: side-by-side comparison showing reserve violations, busy/long-wait stations, and quantified detour/wait advantage.
- **Documented Offline Corridor Cache**: fallback snapshots for `Pune → Mumbai`, `Mumbai → Surat`, and `Pune → Surat` if external APIs time out.

## Honest scope (read this)
- Both ML models are trained on **synthetic data** generated from physics-inspired formulas. Current saved metrics in `backend/app/ml/saved/metrics.json` report energy **RF MAE = 0.953 kWh** vs **10.301 kWh** (distance-only physics baseline) and **18.333 kWh** (mean baseline), and wait-time **RF MAE = 1.504 min** (vs **8.141 min** mean baseline). These show pipeline validation, **not** real-world accuracy. The `/api/trip-feedback` endpoint is the path to real data. (Regenerate `v15` models locally with `python -c "from app.ml.models import ml_service"` to produce updated `metrics.json`, `ablation_results.csv`, and `evaluation_summary.csv`.)
- Charger **locations** come from OpenChargeMap when reachable plus a curated list marked "Simulated"; **queue/availability is simulated** (no public real-time feed).
- If real elevation or live traffic is unavailable, documented defaults are used.

### Real-data validation (IEEE VED)
- **Dataset citation:** Oh, G., LeBlanc, D. J., & Peng, H. (2020). *Vehicle Energy Dataset (VED), A Large-Scale Dataset for Vehicle Energy Consumption Research*. IEEE Transactions on Intelligent Transportation Systems (`https://github.com/gsoh/VED`, Apache-2.0 License).
- **Scope:** Filters strictly to the 3 pure-EV 2013 Nissan Leaf (24 kWh) vehicles (`EngineType == "EV"`) in Michigan (2017–18). This is a real-world sanity check, **not** a claim of accuracy for Indian vehicles.
- **Run locally (from `backend/`):**
  ```bash
  PYTHONPATH=. python scripts/validate_on_ved.py \
    --data-dir /path/to/ved_csvs \
    --static-xlsx /path/to/VED_Static_Data_PHEV&EV.xlsx \
    --out-dir app/ml/saved
  ```
  Outputs `validation_ved.json`, `validation_ved_trips.csv`, and `validation_ved_scatter.png`, served via `GET /api/ml/real-validation`.

## Run locally
```bash
# backend (optional keys: copy backend/.env.example to backend/.env)
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000

# frontend (new terminal)
cd frontend
npm install
npm run dev          # http://localhost:5173 (proxies /api to :8000)
```
Tests: `cd backend && python -m pytest -q`

## Deploy (Render)
- **Backend** (Web Service): root `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Add env vars `TOMTOM_API_KEY`, `OPENCHARGEMAP_API_KEY`, `OPENROUTESERVICE_API_KEY` in the dashboard (never commit `.env`).
- **Frontend** (Static Site): root `frontend`, build `npm install && npm run build`, publish `dist`. Env var `VITE_API_URL=https://<your-backend>.onrender.com/api`.
  The build needs `src/vite-env.d.ts` (included) so `import.meta.env` type-checks.

## Demo presets
Normal (80%) · Low Battery (20%) · High Traffic · Busy Stations · Charging Stop Required · No Feasible Route (10%).
