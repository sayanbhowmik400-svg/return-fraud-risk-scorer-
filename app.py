import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
import shap
import streamlit as st

from src.audit_log import (
    get_recent_decisions,
    get_recent_logs,
    log_analyst_decision,
    log_prediction,
)

PROJECT_ROOT = Path(__file__).resolve().parent
ARTIFACTS_DIR = PROJECT_ROOT / "artifacts"

st.set_page_config(
    page_title="Verity Risk — Streamlit Fallback Console",
    page_icon="🛡️",
    layout="wide",
)

st.markdown(
    """
    <style>
      .stApp {
        background-color: #040F0D;
        color: #E6EFEF;
      }
      div[data-testid="stMetric"] {
        background-color: #0C1D1A;
        border: 1px solid #3A5651;
        border-radius: 10px;
        padding: 12px 16px;
      }
      .vr-card {
        background-color: #0C1D1A;
        border: 1px solid #3A5651;
        border-radius: 12px;
        padding: 16px;
        margin-bottom: 12px;
      }
      .vr-pill-risk {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 999px;
        background: rgba(165, 103, 18, 0.25);
        border: 1px solid #DE7D0A;
        color: #DE7D0A;
        font-family: monospace;
        font-size: 12px;
      }
      .vr-pill-safe {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 999px;
        background: rgba(145, 150, 104, 0.20);
        border: 1px solid #919668;
        color: #E6EFEF;
        font-family: monospace;
        font-size: 12px;
      }
    </style>
    """,
    unsafe_allow_html=True,
)

PRESETS = {
    "Wardrobing Shoe (₹10k)": {
        "case_id": "ORD-100001",
        "account_age_days": 5,
        "total_orders": 1,
        "avg_order_value": 1200.0,
        "order_value": 10000.0,
        "return_rate_30d": 0.60,
        "days_to_return": 3,
        "is_cod": 1,
        "is_high_risk_category": 1,
        "accounts_sharing_address": 2,
        "is_weekend_order": 1,
    },
    "New-Account COD": {
        "case_id": "ORD-100002",
        "account_age_days": 1,
        "total_orders": 0,
        "avg_order_value": 6500.0,
        "order_value": 6500.0,
        "return_rate_30d": 0.00,
        "days_to_return": 2,
        "is_cod": 1,
        "is_high_risk_category": 1,
        "accounts_sharing_address": 1,
        "is_weekend_order": 1,
    },
    "Genuine Return": {
        "case_id": "ORD-100000",
        "account_age_days": 540,
        "total_orders": 24,
        "avg_order_value": 2000.0,
        "order_value": 1800.0,
        "return_rate_30d": 0.05,
        "days_to_return": 7,
        "is_cod": 0,
        "is_high_risk_category": 0,
        "accounts_sharing_address": 1,
        "is_weekend_order": 0,
    },
}


@st.cache_resource
def load_artifacts():
    model_path = ARTIFACTS_DIR / "model.joblib"
    metrics_path = ARTIFACTS_DIR / "metrics.json"
    oof_path = ARTIFACTS_DIR / "oof_preds.csv"
    if not (model_path.exists() and metrics_path.exists() and oof_path.exists()):
        return None
    bundle = joblib.load(model_path)
    metrics = json.loads(metrics_path.read_text())
    oof = pd.read_csv(oof_path)
    explainer = shap.TreeExplainer(bundle["model"])
    return bundle, metrics, oof, explainer


def render_network_svg(
    account_age_days: int,
    total_orders: int,
    shared_accounts: int,
    order_value: float,
    is_cod: int,
    days_to_return: int,
    return_rate_30d: float,
    high_risk: bool,
) -> None:
    edge_color = "#DE7D0A" if high_risk else "#919668"
    ring_color = "#DE7D0A" if shared_accounts > 1 else "#3A5651"
    svg = f"""
    <svg viewBox="0 0 680 190" style="width:100%;background:#040F0D;border:1px solid #3A5651;border-radius:10px;padding:6px;">
      <line x1="205" y1="60" x2="265" y2="95" stroke="{edge_color}" stroke-width="2" stroke-dasharray="6 6" />
      <line x1="205" y1="140" x2="265" y2="95" stroke="{ring_color}" stroke-width="2" stroke-dasharray="6 6" />
      <line x1="415" y1="95" x2="475" y2="60" stroke="#C4D8DA" stroke-width="1.5" stroke-dasharray="4 4" />
      <line x1="415" y1="95" x2="475" y2="140" stroke="{edge_color}" stroke-width="2" />

      <g transform="translate(30,34)">
        <rect width="175" height="52" rx="8" fill="#142B27" stroke="#3A5651" />
        <text x="14" y="22" fill="#C4D8DA" font-size="11" font-weight="600">ACCOUNT</text>
        <text x="14" y="40" fill="#E6EFEF" font-size="12">{account_age_days}d · {total_orders} orders</text>
      </g>

      <g transform="translate(30,114)">
        <rect width="175" height="52" rx="8" fill="#142B27" stroke="{ring_color}" />
        <text x="14" y="22" fill="#BEBCC2" font-size="11" font-weight="600">ADDRESS RING</text>
        <text x="14" y="40" fill="#E6EFEF" font-size="12">{shared_accounts} linked account(s)</text>
      </g>

      <g transform="translate(265,66)">
        <rect width="150" height="58" rx="8" fill="#142B27" stroke="{edge_color}" stroke-width="1.5" />
        <text x="14" y="24" fill="#DE7D0A" font-size="11" font-weight="600">RETURN CASE</text>
        <text x="14" y="44" fill="#E6EFEF" font-size="13">₹{order_value:,.0f}</text>
      </g>

      <g transform="translate(475,34)">
        <rect width="175" height="52" rx="8" fill="#142B27" stroke="#3A5651" />
        <text x="14" y="22" fill="#C4D8DA" font-size="11" font-weight="600">PAYMENT RAIL</text>
        <text x="14" y="40" fill="#E6EFEF" font-size="12">{"COD · Elevated" if is_cod else "Prepaid · Standard"}</text>
      </g>

      <g transform="translate(475,114)">
        <rect width="175" height="52" rx="8" fill="#142B27" stroke="#3A5651" />
        <text x="14" y="22" fill="#919668" font-size="11" font-weight="600">RETURN WINDOW</text>
        <text x="14" y="40" fill="#E6EFEF" font-size="12">{days_to_return}d · {return_rate_30d*100:.0f}% 30d</text>
      </g>
    </svg>
    """
    st.markdown(svg, unsafe_allow_html=True)


st.title("Verity Risk — Investigation Console (Streamlit Fallback)")
st.caption("Slate-teal triage view backed by XGBoost, SHAP explanations, ROI simulation, and SQLite audit logs.")

loaded = load_artifacts()
if loaded is None:
    st.error(
        f"Artifacts not found in `{ARTIFACTS_DIR}`. Run:\n\n"
        "```bash\npython src/generate_data.py\npython src/train.py\n```"
    )
    st.stop()

bundle, metrics, oof, explainer = loaded
model = bundle["model"]
features = bundle["features"]
model_version = bundle["version"]

# Top telemetry strip
recent_logs = get_recent_logs(25)
baseline_aov = float(metrics.get("baseline_order_value_mean", 3300.0))
if recent_logs:
    recent_aov = float(np.mean([r[2] for r in recent_logs]))
    drift_ratio = recent_aov / max(baseline_aov, 1.0)
    drift_status = "ALERT" if (drift_ratio > 1.8 or drift_ratio < 0.5) else "HEALTHY"
else:
    recent_aov = baseline_aov
    drift_status = "NO DATA"

m1, m2, m3, m4 = st.columns(4)
m1.metric("Model Version", model_version)
m2.metric("OOF PR-AUC", f"{metrics.get('xgboost_pr_auc', 0):.4f}")
m3.metric("OOF ROC-AUC", f"{metrics.get('xgboost_roc_auc', 0):.4f}")
m4.metric("Order Drift Status", drift_status, delta=f"₹{recent_aov:,.0f} vs ₹{baseline_aov:,.0f}")

# Sidebar presets & signal controls
with st.sidebar:
    st.header("Alert Queue Presets")
    preset_name = st.selectbox("Select Case", list(PRESETS.keys()))
    preset = PRESETS[preset_name]

    case_id = st.text_input("Case ID", value=preset["case_id"])
    account_age_days = st.number_input("Account Age (days)", 0, 3650, int(preset["account_age_days"]))
    total_orders = st.number_input("Total Orders", 0, 500, int(preset["total_orders"]))
    avg_order_value = st.number_input("Avg Order Value (₹)", 100.0, 100000.0, float(preset["avg_order_value"]), step=100.0)
    order_value = st.number_input("Order Value (₹)", 100.0, 200000.0, float(preset["order_value"]), step=100.0)
    return_rate_30d = st.slider("30-Day Return Rate", 0.0, 1.0, float(preset["return_rate_30d"]), 0.05)
    days_to_return = st.number_input("Days to Return", 0, 60, int(preset["days_to_return"]))
    is_cod = st.selectbox("Payment Rail", [0, 1], index=int(preset["is_cod"]), format_func=lambda v: "COD" if v else "Prepaid")
    is_high_risk_category = st.selectbox("High-Risk Category", [0, 1], index=int(preset["is_high_risk_category"]), format_func=lambda v: "Yes" if v else "No")
    accounts_sharing_address = st.number_input("Accounts Sharing Address", 1, 20, int(preset["accounts_sharing_address"]))
    is_weekend_order = st.selectbox("Weekend Order", [0, 1], index=int(preset["is_weekend_order"]), format_func=lambda v: "Yes" if v else "No")
    score_clicked = st.button("Score Return Case", type="primary", use_container_width=True)

basket_ratio = round(order_value / max(avg_order_value, 1.0), 2)
row = pd.DataFrame(
    [
        {
            "account_age_days": account_age_days,
            "total_orders": total_orders,
            "avg_order_value": avg_order_value,
            "order_value": order_value,
            "basket_ratio": basket_ratio,
            "return_rate_30d": return_rate_30d,
            "days_to_return": days_to_return,
            "is_cod": is_cod,
            "is_high_risk_category": is_high_risk_category,
            "accounts_sharing_address": accounts_sharing_address,
            "is_weekend_order": is_weekend_order,
        }
    ]
)[features]

prob = float(model.predict_proba(row)[0, 1])
cold_start = total_orders == 0 and order_value >= 5000 and is_cod == 1
if cold_start:
    prob = max(prob, 0.55)

if prob < 0.35:
    decision = "AUTO_APPROVE"
elif prob < 0.70:
    decision = "MANUAL_REVIEW"
else:
    decision = "STRICT_PICKUP_QC"

shap_vals = explainer.shap_values(row)[0]
top_idx = np.argsort(np.abs(shap_vals))[::-1][:3]
reasons = [
    {
        "feature": features[i],
        "impact": round(float(shap_vals[i]), 4),
        "direction": "increases_risk" if shap_vals[i] > 0 else "lowers_risk",
    }
    for i in top_idx
]
if cold_start:
    reasons.insert(0, {"feature": "cold_start_rule", "impact": 0.55, "direction": "increases_risk"})

if score_clicked:
    log_prediction(
        model_version,
        order_value,
        prob,
        decision,
        [f"{r['feature']}:{r['impact']:+.2f}" for r in reasons],
    )
    st.toast(f"Scored {case_id}: {decision} ({prob*100:.1f}%)")

tab_triage, tab_roi, tab_audit = st.tabs(["Triage & Graph", "ROI Simulator", "Audit & Overrides"])

with tab_triage:
    left, right = st.columns([2, 1])
    with left:
        st.subheader("Connected Return Network")
        render_network_svg(
            account_age_days=int(account_age_days),
            total_orders=int(total_orders),
            shared_accounts=int(accounts_sharing_address),
            order_value=float(order_value),
            is_cod=int(is_cod),
            days_to_return=int(days_to_return),
            return_rate_30d=float(return_rate_30d),
            high_risk=prob >= 0.70,
        )
        st.markdown(
            f"""
            <div class="vr-card">
              <strong>Timeline</strong><br/>
              • <code>T-5d</code> Order placed for <strong>₹{order_value:,.0f}</strong> (basket ratio: <code>{basket_ratio}x</code>)<br/>
              • <code>T-{days_to_return}d</code> Delivered to address shared by <strong>{accounts_sharing_address}</strong> account(s)<br/>
              • <code>NOW</code> Return requested (30d return rate: <strong>{return_rate_30d*100:.0f}%</strong>)
            </div>
            """,
            unsafe_allow_html=True,
        )

    with right:
        st.subheader("Decision & SHAP Evidence")
        pill_cls = "vr-pill-risk" if prob >= 0.35 else "vr-pill-safe"
        st.markdown(
            f'<span class="{pill_cls}">{decision} · {prob*100:.1f}%</span>',
            unsafe_allow_html=True,
        )
        st.dataframe(pd.DataFrame(reasons), use_container_width=True, hide_index=True)

        override_choice = st.selectbox(
            "Analyst Override",
            ["AUTO_APPROVE", "MANUAL_REVIEW", "STRICT_PICKUP_QC"],
            index=["AUTO_APPROVE", "MANUAL_REVIEW", "STRICT_PICKUP_QC"].index(decision),
        )
        override_note = st.text_input("Case Evidence Note", placeholder="e.g., Box seal intact, sole scuff verified")
        if st.button("Save Analyst Decision", use_container_width=True):
            log_analyst_decision(case_id, override_choice, override_note)
            st.success(f"Saved override {override_choice} for {case_id}")

with tab_roi:
    st.subheader("Threshold & ROI Policy Simulator")
    c1, c2, c3, c4 = st.columns(4)
    review_cost = c1.number_input("Review Cost (₹)", 0.0, 2000.0, 100.0, step=10.0)
    fraud_loss = c2.number_input("Fraud Loss (₹)", 0.0, 25000.0, 1500.0, step=100.0)
    low_thr = c3.slider("Low Threshold", 0.05, 0.60, 0.35, 0.05)
    high_thr = c4.slider("High Threshold", 0.50, 0.95, 0.70, 0.05)

    if low_thr >= high_thr:
        st.warning("Low threshold must be less than high threshold.")
    else:
        p = oof["y_prob"].values
        y = oof["y_true"].values
        auto_mask = p < low_thr
        med_mask = (p >= low_thr) & (p < high_thr)
        high_mask = p >= high_thr

        baseline_loss = float((y == 1).sum() * fraud_loss)
        missed_fraud_cost = float(((y == 1) & auto_mask).sum() * fraud_loss)
        qc_cost = float((med_mask.sum() + high_mask.sum()) * review_cost)
        net_savings = baseline_loss - (missed_fraud_cost + qc_cost)

        r1, r2, r3, r4 = st.columns(4)
        r1.metric("Auto-Approve", f"{int(auto_mask.sum()):,}")
        r2.metric("Manual Review", f"{int(med_mask.sum()):,}")
        r3.metric("Strict Pickup QC", f"{int(high_mask.sum()):,}")
        r4.metric("Net Savings", f"₹{net_savings:,.0f}")

with tab_audit:
    st.subheader("Recent Scored Predictions")
    logs = get_recent_logs(25)
    if logs:
        logs_df = pd.DataFrame(
            logs,
            columns=["timestamp", "model_version", "order_value", "risk_score", "decision", "reasons"],
        )
        st.dataframe(logs_df, use_container_width=True, hide_index=True)
    else:
        st.info("No predictions logged yet.")

    st.subheader("Recent Analyst Overrides")
    decisions = get_recent_decisions(25)
    if decisions:
        dec_df = pd.DataFrame(
            decisions,
            columns=["timestamp", "case_id", "override_decision", "note"],
        )
        st.dataframe(dec_df, use_container_width=True, hide_index=True)
    else:
        st.info("No analyst overrides logged yet.")
