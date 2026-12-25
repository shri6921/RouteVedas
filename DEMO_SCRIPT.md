# RouteVedas — Timed 3-Minute Judge Demo Script

## Before Stepping Up (T-2 min)
1. Run `./scripts/prewarm.sh` against your deployed backend (or start local `uvicorn app.main:app --port 8000` + `npm run dev`).
2. Keep one browser tab open on `/` (`Journey Planner`) and one backup tab ready on `http://localhost:5173`.
3. Have a 90-second screen-recorded backup video saved locally in case Wi-Fi drops completely.

## 0:00 – 0:25 | Hook & Baseline (Scenario A)
- Open **Journey Planner** and point out the **Judge Demo Mode** bar at the top.
- Click **A: Normal 80%**.
- Say: *"Standard maps only optimize drive time. RouteVedas optimizes total EV arrival time: drive + detour + charging + ML-predicted queue wait, subject to your reserve SOC."*

## 0:25 – 1:10 | The "Aha!" Moment (Scenario B)
- Click **B: Low Battery 20% + Busy**.
- Scroll briefly to **Normal Planner vs. RouteVedas** and the **Route Cards**.
- Point out:
  - Red failure badges on the naive fastest route (`Below Reserve` / `Busy: 0 free ports` / `Long Wait`).
  - The quantified advantage sentence and the rejected-charger line (e.g., *"Rejected Hinjewadi Phase 2: ... 0/6 ports free"*).
  - ML energy estimate with uncertainty (`± σ` and P10–P90 tooltip).

## 1:10 – 1:45 | Energy Impact & Graceful Infeasibility (Scenarios C & D)
- Click **C: High Traffic + AC (+8%)** — note how energy draw and ETA shift with cabin AC and congestion.
- Click **D: No Feasible 10%** — highlight the graceful recovery banner showing the farthest reachable km, deficit kWh, and nearest reachable charger.

## 1:45 – 2:20 | Long Highway Differentiator (Multi-Stop Corridor)
- Scroll to **Multi-Stop Highway Corridor Planner** and click **Preset: Pune → Mumbai → Surat (25%)** (or click Scenario **E**).
- Show the combined SOC curve across legs with the reserve floor reference line and the planned charger sequence.

## 2:20 – 2:45 | OCPP Digital Twin & Slot Reservation
- Switch to **Charging Stations**.
- Click **POST Simulated OCPP Status** in the **OCPP 2.0.1 Webhook Simulator** (flip a station to `0` free ports, queue `4`), then show **Digital Twin Live Update**.
- Click **Reserve Slot (Simulated)** on any station card to show the mock booking ID and UPI-style confirmation stored in SQLite/Postgres.

## 2:45 – 3:00 | Honest AI Transparency
- Switch to **AI Analytics**.
- Emphasize: *"We validate honestly on a synthetic physics-informed dataset against 3 baselines (Mean, Simple Physics, Oracle Physics Upper Bound), include regime-shift and +5% noise tests plus an ablation table, and run a simulated closed-loop calibration demo showing how `/api/trip-feedback` recalibrates on real BMS/OCPP logs."*
