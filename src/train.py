import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = PROJECT_ROOT / "data" / "returns_data.csv"
ARTIFACTS_DIR = PROJECT_ROOT / "artifacts"

FEATURES = [
    "account_age_days",
    "total_orders",
    "avg_order_value",
    "order_value",
    "basket_ratio",
    "return_rate_30d",
    "days_to_return",
    "is_cod",
    "is_high_risk_category",
    "accounts_sharing_address",
    "is_weekend_order",
]
TARGET = "is_fraud"
MODEL_VERSION = "xgb-v1.0"


def main() -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(DATA_PATH)
    X = df[FEATURES]
    y = df[TARGET].values
    groups = df["customer_id"].values

    n_splits = min(5, int(df["customer_id"].nunique()))
    gkf = GroupKFold(n_splits=max(2, n_splits))

    lr_oof = np.zeros(len(df))
    for tr_idx, val_idx in gkf.split(X, y, groups):
        pipe = Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(class_weight="balanced", max_iter=1000)),
        ])
        pipe.fit(X.iloc[tr_idx], y[tr_idx])
        lr_oof[val_idx] = pipe.predict_proba(X.iloc[val_idx])[:, 1]

    scale_pos_weight = (y == 0).sum() / max((y == 1).sum(), 1)
    xgb_oof = np.zeros(len(df))
    for tr_idx, val_idx in gkf.split(X, y, groups):
        model = XGBClassifier(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            scale_pos_weight=scale_pos_weight,
            eval_metric="logloss",
            random_state=42,
        )
        model.fit(X.iloc[tr_idx], y[tr_idx])
        xgb_oof[val_idx] = model.predict_proba(X.iloc[val_idx])[:, 1]

    metrics = {
        "model_version": MODEL_VERSION,
        "rows": int(len(df)),
        "unique_customers": int(df["customer_id"].nunique()),
        "logistic_pr_auc": round(float(average_precision_score(y, lr_oof)), 4),
        "logistic_roc_auc": round(float(roc_auc_score(y, lr_oof)), 4),
        "xgboost_pr_auc": round(float(average_precision_score(y, xgb_oof)), 4),
        "xgboost_roc_auc": round(float(roc_auc_score(y, xgb_oof)), 4),
        "baseline_order_value_mean": round(float(df["order_value"].mean()), 2),
        "baseline_return_rate_mean": round(float(df["return_rate_30d"].mean()), 4),
    }

    final_model = XGBClassifier(
        n_estimators=200,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.85,
        colsample_bytree=0.85,
        scale_pos_weight=scale_pos_weight,
        eval_metric="logloss",
        random_state=42,
    )
    final_model.fit(X, y)

    joblib.dump(
        {"model": final_model, "features": FEATURES, "version": MODEL_VERSION},
        ARTIFACTS_DIR / "model.joblib",
    )
    pd.DataFrame({"y_true": y, "y_prob": xgb_oof}).to_csv(ARTIFACTS_DIR / "oof_preds.csv", index=False)
    (ARTIFACTS_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2))
    print("Training complete:", json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
