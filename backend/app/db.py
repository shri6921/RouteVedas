"""
db.py — Dual-mode database layer for RouteVedas.
- Uses PERMANENT PostgreSQL (Supabase / Neon / Render Postgres) whenever DATABASE_URL is set.
- Falls back seamlessly to local SQLite when DATABASE_URL is empty (zero-friction local testing).
"""
import hashlib
import json
import os
import secrets
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

DB_PATH = Path(__file__).resolve().parent.parent / "ev_smartroute_ai.db"
_RAW_DB_URL = os.getenv("DATABASE_URL", "").strip()
USE_POSTGRES = _RAW_DB_URL.startswith("postgres://") or _RAW_DB_URL.startswith("postgresql://")

if USE_POSTGRES:
    # psycopg2 prefers postgresql:// scheme
    DATABASE_URL = _RAW_DB_URL.replace("postgres://", "postgresql://", 1)
    import psycopg2
    from psycopg2.extras import RealDictCursor
else:
    DATABASE_URL = ""


class DuplicateEmailError(Exception):
    """Raised when signing up with an email that already exists."""


def _connect():
    if USE_POSTGRES:
        return psycopg2.connect(DATABASE_URL)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _placeholder() -> str:
    return "%s" if USE_POSTGRES else "?"


def _hash_password(password: str, salt: Optional[str] = None) -> Tuple[str, str]:
    actual_salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        actual_salt.encode("utf-8"),
        100_000,
    ).hex()
    return digest, actual_salt


def get_db_engine() -> str:
    return "postgresql" if USE_POSTGRES else "sqlite"


def init_db() -> None:
    conn = _connect()
    cur = conn.cursor()
    if USE_POSTGRES:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS trip_feedback (
                id SERIAL PRIMARY KEY,
                distance_km DOUBLE PRECISION NOT NULL,
                avg_speed_kmh DOUBLE PRECISION NOT NULL,
                traffic_density DOUBLE PRECISION NOT NULL,
                elevation_gain_m DOUBLE PRECISION NOT NULL,
                temperature_c DOUBLE PRECISION NOT NULL,
                predicted_kwh DOUBLE PRECISION NOT NULL,
                actual_kwh DOUBLE PRECISION NOT NULL,
                created_at TIMESTAMPTZ DEFAULT NOW()
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                is_demo BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMPTZ DEFAULT NOW()
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS auth_tokens (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ DEFAULT NOW()
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS journey_history (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                origin TEXT DEFAULT '',
                destination TEXT DEFAULT '',
                mode TEXT DEFAULT 'planned',
                distance_km DOUBLE PRECISION NOT NULL,
                duration_min DOUBLE PRECISION NOT NULL,
                avg_speed_kmh DOUBLE PRECISION DEFAULT 0,
                energy_kwh DOUBLE PRECISION DEFAULT 0,
                fuel_saved_inr DOUBLE PRECISION DEFAULT 0,
                co2_saved_kg DOUBLE PRECISION DEFAULT 0,
                notes TEXT DEFAULT '',
                geometry_json TEXT DEFAULT '[]',
                created_at TIMESTAMPTZ DEFAULT NOW()
            )
            """
        )
    else:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS trip_feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                distance_km REAL NOT NULL,
                avg_speed_kmh REAL NOT NULL,
                traffic_density REAL NOT NULL,
                elevation_gain_m REAL NOT NULL,
                temperature_c REAL NOT NULL,
                predicted_kwh REAL NOT NULL,
                actual_kwh REAL NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                is_demo INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS auth_tokens (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS journey_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                origin TEXT DEFAULT '',
                destination TEXT DEFAULT '',
                mode TEXT DEFAULT 'planned',
                distance_km REAL NOT NULL,
                duration_min REAL NOT NULL,
                avg_speed_kmh REAL DEFAULT 0,
                energy_kwh REAL DEFAULT 0,
                fuel_saved_inr REAL DEFAULT 0,
                co2_saved_kg REAL DEFAULT 0,
                notes TEXT DEFAULT '',
                geometry_json TEXT DEFAULT '[]',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
    conn.commit()
    cur.close()
    conn.close()


def _row_to_dict(row: Any) -> Dict[str, Any]:
    item = dict(row)
    if item.get("created_at") is not None:
        item["created_at"] = str(item["created_at"])
    return item


def _row_to_user(row: Any) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "is_demo": bool(row["is_demo"]),
        "created_at": str(row["created_at"]) if row["created_at"] is not None else "",
    }


def _row_to_journey(row: Any) -> Dict[str, Any]:
    item = dict(row)
    raw_geom = item.pop("geometry_json", "[]")
    try:
        item["geometry"] = json.loads(raw_geom or "[]")
    except Exception:
        item["geometry"] = []
    if item.get("created_at") is not None:
        item["created_at"] = str(item["created_at"])
    return item


def save_feedback(
    distance_km: float,
    avg_speed_kmh: float,
    traffic_density: float,
    elevation_gain_m: float,
    temperature_c: float,
    predicted_kwh: float,
    actual_kwh: float,
) -> None:
    init_db()
    p = _placeholder()
    conn = _connect()
    cur = conn.cursor()
    cur.execute(
        f"""
        INSERT INTO trip_feedback (distance_km, avg_speed_kmh, traffic_density, elevation_gain_m, temperature_c, predicted_kwh, actual_kwh)
        VALUES ({p}, {p}, {p}, {p}, {p}, {p}, {p})
        """,
        (distance_km, avg_speed_kmh, traffic_density, elevation_gain_m, temperature_c, predicted_kwh, actual_kwh),
    )
    conn.commit()
    cur.close()
    conn.close()


def get_feedback_count() -> int:
    init_db()
    conn = _connect()
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM trip_feedback")
    count = cur.fetchone()[0]
    cur.close()
    conn.close()
    return int(count)


def get_feedback_rows(limit: int = 500) -> list:
    init_db()
    p = _placeholder()
    conn = _connect()
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    cur.execute(
        f"""
        SELECT id, distance_km, avg_speed_kmh, traffic_density, elevation_gain_m,
               temperature_c, predicted_kwh, actual_kwh, created_at
        FROM trip_feedback
        ORDER BY id DESC
        LIMIT {p}
        """,
        (limit,),
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return [_row_to_dict(r) for r in rows]


# ==================== AUTH HELPERS ====================
def create_user(name: str, email: str, password: str, is_demo: bool = False) -> Dict[str, Any]:
    init_db()
    p = _placeholder()
    clean_email = email.strip().lower()
    pw_hash, salt = _hash_password(password)
    conn = _connect()
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    try:
        demo_val: Any = bool(is_demo) if USE_POSTGRES else (1 if is_demo else 0)
        if USE_POSTGRES:
            cur.execute(
                f"INSERT INTO users (name, email, password_hash, salt, is_demo) VALUES ({p}, {p}, {p}, {p}, {p}) RETURNING id, name, email, is_demo, created_at",
                (name.strip(), clean_email, pw_hash, salt, demo_val),
            )
            row = cur.fetchone()
        else:
            cur.execute(
                f"INSERT INTO users (name, email, password_hash, salt, is_demo) VALUES ({p}, {p}, {p}, {p}, {p})",
                (name.strip(), clean_email, pw_hash, salt, demo_val),
            )
            uid = cur.lastrowid
            cur.execute(f"SELECT id, name, email, is_demo, created_at FROM users WHERE id = {p}", (uid,))
            row = cur.fetchone()
        conn.commit()
        return _row_to_user(row)
    except Exception as exc:
        conn.rollback()
        msg = str(exc).lower()
        if "unique" in msg or "duplicate" in msg or "integrity" in msg:
            raise DuplicateEmailError("An account with this email already exists.") from exc
        raise
    finally:
        cur.close()
        conn.close()


def get_or_create_demo_user() -> Dict[str, Any]:
    init_db()
    p = _placeholder()
    conn = _connect()
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    cur.execute(
        f"SELECT id, name, email, is_demo, created_at FROM users WHERE email = {p}",
        ("demo@routevedas.in",),
    )
    row = cur.fetchone()
    cur.close()
    conn.close()
    if row:
        return _row_to_user(row)

    demo = create_user("Demo Judge (RouteVedas)", "demo@routevedas.in", secrets.token_hex(16), is_demo=True)
    save_journey(
        user_id=demo["id"],
        title="Katraj (Pune) → Mumbai",
        origin="Katraj, Pune",
        destination="Mumbai",
        mode="planned",
        distance_km=152.4,
        duration_min=162.2,
        avg_speed_kmh=56.4,
        energy_kwh=28.28,
        fuel_saved_inr=792.0,
        co2_saved_kg=24.4,
        notes="Tata Nexon EV LR • 80% → 17.2% arrival SOC • 28°C",
        geometry=[[18.4575, 73.8508], [18.5987, 73.7621], [18.7557, 73.4091], [18.8311, 73.2852], [19.0760, 72.8777]],
    )
    save_journey(
        user_id=demo["id"],
        title="AIT Dighi → Shivajinagar (Demo Live)",
        origin="AIT Dighi, Pune",
        destination="Shivajinagar, Pune",
        mode="simulated",
        distance_km=10.4,
        duration_min=27.0,
        avg_speed_kmh=23.2,
        energy_kwh=1.54,
        fuel_saved_inr=76.0,
        co2_saved_kg=1.7,
        notes="Simulated live GPS demo run via Alandi Road.",
        geometry=[[18.6069, 73.8752], [18.5941, 73.8774], [18.5721, 73.8781], [18.5314, 73.8506]],
    )
    return demo


def verify_user(email: str, password: str) -> Optional[Dict[str, Any]]:
    init_db()
    p = _placeholder()
    clean_email = email.strip().lower()
    conn = _connect()
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    cur.execute(f"SELECT * FROM users WHERE email = {p}", (clean_email,))
    row = cur.fetchone()
    cur.close()
    conn.close()
    if not row:
        return None
    check_hash, _ = _hash_password(password, row["salt"])
    if not secrets.compare_digest(check_hash, row["password_hash"]):
        return None
    return _row_to_user(row)


def create_token(user_id: int) -> str:
    init_db()
    p = _placeholder()
    token = secrets.token_urlsafe(32)
    conn = _connect()
    cur = conn.cursor()
    cur.execute(f"INSERT INTO auth_tokens (token, user_id) VALUES ({p}, {p})", (token, user_id))
    conn.commit()
    cur.close()
    conn.close()
    return token


def get_user_by_token(token: str) -> Optional[Dict[str, Any]]:
    if not token:
        return None
    init_db()
    p = _placeholder()
    conn = _connect()
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    cur.execute(
        f"""
        SELECT u.id, u.name, u.email, u.is_demo, u.created_at
        FROM auth_tokens t
        JOIN users u ON u.id = t.user_id
        WHERE t.token = {p}
        """,
        (token,),
    )
    row = cur.fetchone()
    cur.close()
    conn.close()
    return _row_to_user(row) if row else None


# ==================== JOURNEY HISTORY HELPERS ====================
def save_journey(
    user_id: int,
    title: str,
    origin: str = "",
    destination: str = "",
    mode: str = "planned",
    distance_km: float = 0.0,
    duration_min: float = 0.0,
    avg_speed_kmh: float = 0.0,
    energy_kwh: float = 0.0,
    fuel_saved_inr: float = 0.0,
    co2_saved_kg: float = 0.0,
    notes: str = "",
    geometry: Optional[List[List[float]]] = None,
) -> Dict[str, Any]:
    init_db()
    p = _placeholder()
    conn = _connect()
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    params = (
        user_id,
        title.strip() or "EV Journey",
        origin,
        destination,
        mode,
        float(distance_km),
        float(duration_min),
        float(avg_speed_kmh),
        float(energy_kwh),
        float(fuel_saved_inr),
        float(co2_saved_kg),
        notes,
        json.dumps(geometry or []),
    )
    if USE_POSTGRES:
        cur.execute(
            f"""
            INSERT INTO journey_history (
                user_id, title, origin, destination, mode,
                distance_km, duration_min, avg_speed_kmh, energy_kwh,
                fuel_saved_inr, co2_saved_kg, notes, geometry_json
            ) VALUES ({p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p})
            RETURNING *
            """,
            params,
        )
        row = cur.fetchone()
    else:
        cur.execute(
            f"""
            INSERT INTO journey_history (
                user_id, title, origin, destination, mode,
                distance_km, duration_min, avg_speed_kmh, energy_kwh,
                fuel_saved_inr, co2_saved_kg, notes, geometry_json
            ) VALUES ({p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p})
            """,
            params,
        )
        jid = cur.lastrowid
        cur.execute(f"SELECT * FROM journey_history WHERE id = {p}", (jid,))
        row = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()
    return _row_to_journey(row)


def list_journeys(user_id: int) -> List[Dict[str, Any]]:
    init_db()
    p = _placeholder()
    conn = _connect()
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    cur.execute(
        f"SELECT * FROM journey_history WHERE user_id = {p} ORDER BY created_at DESC, id DESC",
        (user_id,),
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return [_row_to_journey(r) for r in rows]


def delete_journey(user_id: int, journey_id: int) -> bool:
    init_db()
    p = _placeholder()
    conn = _connect()
    cur = conn.cursor()
    cur.execute(
        f"DELETE FROM journey_history WHERE id = {p} AND user_id = {p}",
        (journey_id, user_id),
    )
    conn.commit()
    deleted = cur.rowcount > 0
    cur.close()
    conn.close()
    return deleted


# ==================== SIMULATED RESERVATION HELPERS ====================
def _ensure_reservations_table(conn) -> None:
    cur = conn.cursor()
    if USE_POSTGRES:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS reservations (
                id SERIAL PRIMARY KEY,
                booking_id TEXT UNIQUE NOT NULL,
                station_id TEXT NOT NULL,
                station_name TEXT NOT NULL,
                arrival_eta_min DOUBLE PRECISION NOT NULL,
                power_kw DOUBLE PRECISION NOT NULL,
                amount_inr INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'CONFIRMED_SIMULATED',
                created_at TIMESTAMPTZ DEFAULT NOW()
            )
            """
        )
    else:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS reservations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                booking_id TEXT UNIQUE NOT NULL,
                station_id TEXT NOT NULL,
                station_name TEXT NOT NULL,
                arrival_eta_min REAL NOT NULL,
                power_kw REAL NOT NULL,
                amount_inr INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'CONFIRMED_SIMULATED',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
    conn.commit()
    cur.close()


def create_reservation(
    booking_id: str,
    station_id: str,
    station_name: str,
    arrival_eta_min: float,
    power_kw: float,
    amount_inr: int = 199,
) -> Dict[str, Any]:
    init_db()
    p = _placeholder()
    conn = _connect()
    _ensure_reservations_table(conn)
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    cur.execute(
        f"""
        INSERT INTO reservations (booking_id, station_id, station_name, arrival_eta_min, power_kw, amount_inr, status)
        VALUES ({p}, {p}, {p}, {p}, {p}, {p}, 'CONFIRMED_SIMULATED')
        """,
        (booking_id, station_id, station_name, arrival_eta_min, power_kw, amount_inr),
    )
    conn.commit()
    cur.close()
    conn.close()
    return {
        "booking_id": booking_id,
        "station_id": station_id,
        "station_name": station_name,
        "arrival_eta_min": round(float(arrival_eta_min), 1),
        "power_kw": float(power_kw),
        "amount_inr": int(amount_inr),
        "status": "CONFIRMED_SIMULATED",
        "upi_ref": f"UPI-{booking_id.replace('RV-', '')}",
    }


def list_reservations(limit: int = 25) -> list:
    init_db()
    p = _placeholder()
    conn = _connect()
    _ensure_reservations_table(conn)
    cur = conn.cursor(cursor_factory=RealDictCursor) if USE_POSTGRES else conn.cursor()
    cur.execute(
        f"""
        SELECT booking_id, station_id, station_name, arrival_eta_min, power_kw, amount_inr, status, created_at
        FROM reservations
        ORDER BY id DESC
        LIMIT {p}
        """,
        (limit,),
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return [_row_to_dict(r) for r in rows]
