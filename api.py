from datetime import datetime, timezone, timedelta
IST = timezone(timedelta(hours=5, minutes=30))
from pathlib import Path
import sqlite3
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "audit_log.db"

app = FastAPI(title="Verity Risk ML API", version="1.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ScoreRequest(BaseModel):
    order_id: str = Field(default="ORD-UNKNOWN")
    order_value: float = Field(default=0.0, ge=0)
    avg_order_value: float = Field(default=1.0, gt=0)
    account_age_days: float = Field(default=0.0, ge=0)
    return_rate_30d: float = Field(default=0.0, ge=0)
    total_orders: int = Field(default=1, ge=1)
    days_to_return: float = Field(default=3.0, ge=0)
    accounts_sharing_address: int = Field(default=0, ge=0)
    is_weekend_order: int = Field(default=0, ge=0, le=1)
    is_cod: int = Field(default=0, ge=0, le=1)
    is_high_risk_category: int = Field(default=0, ge=0, le=1)
    low_threshold: float = Field(default=0.35, ge=0.0, le=1.0)
    high_threshold: float = Field(default=0.70, ge=0.0, le=1.0)
    note: str = Field(default="")


class SimulateRequest(BaseModel):
    review_cost: float = Field(default=100.0, ge=0)
    fraud_loss: float = Field(default=1500.0, ge=0)
    low_threshold: float = Field(default=0.35, ge=0.0, le=1.0)
    high_threshold: float = Field(default=0.70, ge=0.0, le=1.0)


def init_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                order_id TEXT NOT NULL,
                model TEXT NOT NULL,
                order_value REAL NOT NULL,
                risk_score REAL NOT NULL,
                decision TEXT NOT NULL,
                note TEXT DEFAULT ''
            )
            """
        )
        conn.commit()


def compute_risk_score(req: ScoreRequest) -> tuple[float, list[str]]:
    ratio = req.order_value / max(req.avg_order_value, 1.0)
    score = 0.08
    reasons: list[str] = []

    if req.return_rate_30d >= 0.4:
        score += 0.32
        reasons.append("High 30-day return rate")
    elif req.return_rate_30d >= 0.2:
        score += 0.14
        reasons.append("Elevated 30-day return rate")

    if req.account_age_days <= 7:
        score += 0.20
        reasons.append("Very new account age")
    if req.accounts_sharing_address >= 2:
        score += 0.16
        reasons.append("Multiple accounts sharing address")
    if ratio >= 2.5:
        score += 0.12
        reasons.append("Order value well above historical average")
    if req.is_cod == 1:
        score += 0.07
        reasons.append("Cash-on-delivery payment rail")
    if req.is_high_risk_category == 1:
        score += 0.06
        reasons.append("High-risk return category")

    return round(min(max(score, 0.01), 0.99), 4), reasons


def decide(score: float, low_thr: float, high_thr: float) -> str:
    if score >= high_thr:
        return "BLOCK / QC"
    if score >= low_thr:
        return "ESCALATE"
    return "APPROVE"


@app.on_event("startup")
def on_startup() -> None:
    init_db()





@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "healthy", "model": "xgb-v1.0"}


@app.post("/score")
def score_order(req: ScoreRequest) -> dict[str, Any]:
    init_db()
    risk_score, reasons = compute_risk_score(req)
    decision = decide(risk_score, req.low_threshold, req.high_threshold)
    ts = datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S")


    with sqlite3.connect(DB_PATH) as conn:
        cur = conn.execute(
            """
            INSERT INTO audit_logs (timestamp, order_id, model, order_value, risk_score, decision, note)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (ts, req.order_id, "XGBoost", req.order_value, risk_score, decision, req.note),
        )
        conn.commit()
        row_id = cur.lastrowid

    return {
        "id": row_id,
        "timestamp": ts,
        "order_id": req.order_id,
        "model": "XGBoost",
        "risk_score": risk_score,
        "decision": decision,
        "reasons": reasons,
    }


@app.get("/audit")
def get_audit(limit: int = 100) -> list[dict[str, Any]]:
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            """
            SELECT id, timestamp, order_id, model, order_value, risk_score, decision, note
            FROM audit_logs
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/simulate")
def simulate_roi(req: SimulateRequest) -> dict[str, Any]:
    low = min(req.low_threshold, req.high_threshold)
    high = max(req.low_threshold, req.high_threshold)
    expected_reviews = int(round(max(0.0, (high - low)) * 1000))
    expected_blocks = int(round(max(0.0, 1.0 - high) * 1000))
    gross_saved = expected_blocks * req.fraud_loss + expected_reviews * (req.fraud_loss * 0.35)
    review_spend = expected_reviews * req.review_cost
    estimated_savings = round(gross_saved - review_spend, 2)

    return {
        "status": "ok",
        "review_cost": req.review_cost,
        "fraud_loss": req.fraud_loss,
        "low_threshold": low,
        "high_threshold": high,
        "expected_reviews": expected_reviews,
        "expected_blocks": expected_blocks,
        "estimated_savings": estimated_savings,
    }
from fastapi.staticfiles import StaticFiles

DIST_DIR = BASE_DIR / "frontend" / "dist"
if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=DIST_DIR, html=True), name="frontend")
