# EV SmartRoute AI

An AI-powered electric vehicle route optimization platform built with **React + Vite + TypeScript**, **FastAPI**, **Scikit-learn**, **OSRM**, **Leaflet**, and **Recharts**.

## Features
- **ML Model 1 (`RandomForestRegressor`):** Predicts EV energy consumption (kWh) from distance, speed, traffic density, elevation, and temperature.
- **ML Model 2 (`RandomForestRegressor`):** Predicts charging station waiting time (min) from queue length, available ports, hour of day, demand, and charging duration.
- **Simulated Charging Stations:** Clearly labelled simulated port availability, queue length, and kW power along OSRM road routes.
- **Battery Feasibility & Optimization:** Enforces minimum reserve %, inserts charging stops when needed, and explains the recommended route.
- **Demo Mode:** 1-click presets for **Normal Journey**, **Low Battery (30%)**, **Heavy Traffic**, and **Busy Charging Station**.

## Setup & Run

### 1. Backend (FastAPI + Scikit-learn)
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Run Unit Tests
```bash
cd backend
pytest -v
```

### 3. Frontend (React + Vite + TypeScript)
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` and test **Pune → Mumbai** across all 4 Demo Mode scenarios!
