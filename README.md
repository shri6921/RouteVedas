# RouteVedas — AI EV Route & Charging Planner

Team RouteVedas · Smart Mobility Innovation Challenge 2026 (AIT Pune)
Team: Shrinath Shrimangale (leader), Satyajit Shelke, Vaibhav Shrimangale, Sanchi Gaikwad

**Live demo:** https://routevedas-0vv1.onrender.com  (free hosting: first load may take ~30–60 s while the server wakes up)

## Problem
EV drivers plan trips around range anxiety, traffic and uncertain charger availability. RouteVedas plans a route that considers **distance, live traffic, charging-station availability and battery range**, and recommends the best of three alternatives.

## How it works
1. Fetches up to 3 alternative routes (TomTom live traffic when a key is set, otherwise OSRM / OpenRouteService).
2. **ML model 1** (RandomForest) predicts trip energy (kWh) from distance, speed, traffic, elevation, temperature.
3. If the battery would drop below the reserve (default 15%), a charging stop is inserted automatically from stations along the corridor.
4. **ML model 2** (RandomForest) predicts the waiting time at each charger from queue length, free ports, hour and demand.
5. Routes are labelled by what they achieve (Fastest = least total time, Energy Efficient = least kWh, Balanced = the rest) and scored; the best feasible route is recommended with a plain-language explanation.

## Stack
React + TypeScript + Vite + Tailwind + Leaflet + Recharts · FastAPI · scikit-learn · SQLite (trip feedback) · TomTom, OSRM/OpenRouteService, Open-Meteo, OpenChargeMap.

## Honest scope (read this)
- Both ML models are trained on **synthetic data** generated from physics-inspired formulas. Reported errors (energy MAE ≈ 1.75 kWh vs 9.26 kWh for a distance-only baseline and 20.3 for a mean baseline; wait-time MAE ≈ 1.5 min) show the pipeline works, **not** real-world accuracy. The Trip Feedback endpoint is the path to real data.
- Charger **locations** come from OpenChargeMap when reachable plus a curated list marked "Simulated"; **queue/availability is simulated** (no public real-time feed).
- If real elevation or live traffic is unavailable, documented defaults are used.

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
