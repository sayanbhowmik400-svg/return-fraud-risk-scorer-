from datetime import datetime
from pathlib import Path
import sqlite3

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DB_PATH = PROJECT_ROOT / "artifacts" / "audit_log.db"


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS predictions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT,
                model_version TEXT,
                order_value REAL,
                risk_score REAL,
                decision TEXT,
                reasons TEXT
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS analyst_decisions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT,
                case_id TEXT,
                override_decision TEXT,
                note TEXT
            )
        """)


def log_prediction(
    model_version: str,
    order_value: float,
    risk_score: float,
    decision: str,
    reasons: list[str],
) -> None:
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """INSERT INTO predictions (timestamp, model_version, order_value, risk_score, decision, reasons)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                datetime.now().isoformat(timespec="seconds"),
                model_version,
                float(order_value),
                float(risk_score),
                decision,
                " | ".join(reasons),
            ),
        )


def log_analyst_decision(case_id: str, override_decision: str, note: str = "") -> None:
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """INSERT INTO analyst_decisions (timestamp, case_id, override_decision, note)
               VALUES (?, ?, ?, ?)""",
            (
                datetime.now().isoformat(timespec="seconds"),
                case_id,
                override_decision,
                note,
            ),
        )


def get_recent_logs(limit: int = 25):
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        return conn.execute(
            """SELECT timestamp, model_version, order_value, risk_score, decision, reasons
               FROM predictions ORDER BY id DESC LIMIT ?""",
            (limit,),
        ).fetchall()


def get_recent_decisions(limit: int = 25):
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        return conn.execute(
            """SELECT timestamp, case_id, override_decision, note
               FROM analyst_decisions ORDER BY id DESC LIMIT ?""",
            (limit,),
        ).fetchall()
