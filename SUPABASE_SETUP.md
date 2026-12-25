# Permanent Cloud Database Setup (Free Supabase PostgreSQL — 3 Minutes)

Render free tier resets local SQLite files when the server restarts. Connecting **Supabase PostgreSQL** makes your **Users, Login Sessions, Journey History, and ML Trip Feedback 100% permanent**!

## Step 1: Create Free Supabase Database
1. Go to [supabase.com](https://supabase.com/) → **Start your project** (Free, no credit card).
2. Create a new project (e.g., `routevedas-prod`) and choose **Mumbai (`ap-south-1`)** region.
3. Click **Connect** at the top → copy the **Session Pooler** or **URI** connection string:
   ```text
   postgresql://postgres.<ref>:<YOUR_PASSWORD>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres
   ```
   *(Replace `<YOUR_PASSWORD>` with the database password you chose.)*

## Step 2: Test Locally in VS Code
1. Open `backend/.env` (copy from `backend/.env.example` if missing).
2. Paste:
   ```env
   DATABASE_URL=postgresql://postgres.<ref>:<YOUR_PASSWORD>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres
   ```
3. Run:
   ```powershell
   cd backend
   python -m pip install -r requirements.txt
   python -m uvicorn app.main:app --reload --port 8000
   ```
4. Tables (`users`, `auth_tokens`, `journey_history`, `trip_feedback`) are **auto-created** on first request! Check `http://127.0.0.1:8000/api/health` — it will show `"database": "postgresql"`.

## Step 3: Deploy Permanently on Render
1. Open your **Render Backend Service** → **Environment**.
2. Add environment variable:
   - Key: `DATABASE_URL`
   - Value: *(same Supabase URI)*
3. Save & Redeploy — push code to GitHub `main`, and all hackathon users & journeys persist forever!

> **Note:** If `DATABASE_URL` is left empty, RouteVedas automatically uses local SQLite — zero crashes either way.
