import sqlite3
from pathlib import Path
from typing import List, Dict, Any

DB_PATH = Path(__file__).resolve().parent.parent / "ev_smartroute_ai.db"


def init_db() -> None:
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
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
    conn.commit()
    conn.close()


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
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        """
        INSERT INTO trip_feedback (distance_km, avg_speed_kmh, traffic_density, elevation_gain_m, temperature_c, predicted_kwh, actual_kwh)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (distance_km, avg_speed_kmh, traffic_density, elevation_gain_m, temperature_c, predicted_kwh, actual_kwh),
    )
    conn.commit()
    conn.close()


def get_feedback_count() -> int:
    init_db()
    conn = sqlite3.connect(DB_PATH)
    count = conn.execute("SELECT COUNT(*) FROM trip_feedback").fetchone()[0]
    conn.close()
    return int(count)
