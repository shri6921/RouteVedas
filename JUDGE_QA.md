# RouteVedas — Judge Q&A Prep

## 1. Why not just use Google Maps?
Google Maps optimizes drive time and treats EV chargers as passive pins. RouteVedas solves a constrained EV optimization problem:
`minimize total_time = drive_time + detour_time + charging_time + predicted_wait_time`, subject to `SOC >= min_reserve` at every segment and charger power limits. It explicitly rejects busy/long-wait stations when better reachable alternatives exist.

## 2. Is the data real or simulated?
We label every data source transparently:
- **Real APIs (when configured/reachable):** TomTom Live Traffic, OSRM / OpenRouteService road geometry & elevation, OpenChargeMap station locations & kW, Open-Meteo ambient temperature.
- **Simulated / Digital Twin:** Public CPOs in India do not expose open real-time port occupancy APIs, so queue occupancy uses a deterministic OCPP 2.0.1-ready digital twin (`POST /api/ocpp/webhook`).
- **Offline Cache:** If external APIs timeout on flaky Wi-Fi, demo corridors (`Pune → Mumbai`, `Mumbai → Surat`, `Pune → Surat`) fall back to documented cached snapshots labeled `Cached Fallback Data`.

## 3. Is the AI real or just hard-coded rules?
Both ML predictors are real Scikit-learn `RandomForestRegressor` models (`n_estimators=80`, `max_depth=12`) serialized with `joblib`:
1. Energy rate (`kWh/km`) from speed, traffic density, elevation/km, temperature, and cabin AC load.
2. Charging wait time (`min`) from available ports, avg charge duration, historical demand, hour, nearby traffic, and station power.
Both expose tree-level uncertainty (`± σ`, 10th–90th percentile across trees). Hard constraints (reserve SOC, busy-station preference, infeasibility detection) are intentionally deterministic optimization rules, not ML.

## 4. Why are the synthetic ML metrics so strong? Are they overfitted?
We explicitly avoid claiming production accuracy from synthetic data. Our AI Analytics page states: *"Pipeline validation on synthetic physics-informed dataset; real-world accuracy requires OCPP/BMS data via feedback loop."* We report **3 baselines** (mean, simple `0.165 kWh/km` physics, Oracle Physics (Synthetic Generator Upper Bound) formula), a **held-out steep-elevation/heavy-traffic regime split**, a **+5% Gaussian noise test**, and a **feature ablation table** (dropping elevation, traffic, or AC load).

## 5. What fails today?
- Real-time live port occupancy requires CPO partnerships (OCPP 2.0.1 webhook credentials).
- Live vehicle SOC requires BLE OBD-II hardware or OEM API integration (today simulated via JSON telemetry injector).
- Synthetic datasets cannot capture headwinds, tire pressure, or aggressive driving until calibrated with real logs from `/api/trip-feedback`.

## 6. How does it scale?
The frontend is a static Vite bundle (CDN-friendly). Routing and ML inference are stateless (backed by PostgreSQL/Supabase with automatic SQLite fallback), while OCPP webhook overrides are kept in-memory in this demo. Heavy corridor caching and OCPP webhook events can move to Redis/Kafka in production without changing the frontend API contracts.

## 7. What about Render free-tier cold starts?
We provide `scripts/prewarm.sh` to wake the backend via `/api/health` before judging begins, short timeouts on all external HTTP calls, and a documented offline corridor cache for demo resilience.
