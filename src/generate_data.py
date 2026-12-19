import argparse
from pathlib import Path
import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def generate_dataset(
    n_rows: int = 8000,
    n_customers: int = 2000,
    seed: int = 42,
    start_order_id: int = 100000,
) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    customer_ids = rng.integers(1, n_customers + 1, size=n_rows)

    account_age_days = rng.integers(1, 730, size=n_rows)
    total_orders = rng.integers(0, 45, size=n_rows)
    avg_order_value = rng.uniform(500, 4500, size=n_rows).round(2)
    order_value = (
        avg_order_value * rng.lognormal(mean=0.1, sigma=0.55, size=n_rows)
    ).clip(300, 25000).round(2)
    basket_ratio = (order_value / np.maximum(avg_order_value, 1)).round(2)

    return_rate_30d = rng.beta(1.5, 6.0, size=n_rows).round(3)
    days_to_return = rng.integers(1, 15, size=n_rows)
    is_cod = rng.binomial(1, 0.42, size=n_rows)
    is_high_risk_category = rng.binomial(1, 0.35, size=n_rows)
    accounts_sharing_address = rng.choice([1, 2, 3, 4], size=n_rows, p=[0.78, 0.14, 0.05, 0.03])
    is_weekend_order = rng.binomial(1, 0.32, size=n_rows)

    logit = (
        -3.2
        + 2.4 * return_rate_30d
        + 1.3 * (basket_ratio > 2.0).astype(float)
        + 0.9 * is_cod
        + 0.8 * is_high_risk_category
        + 0.9 * (account_age_days < 15).astype(float)
        + 0.7 * (days_to_return <= 4).astype(float)
        + 0.65 * (accounts_sharing_address > 1).astype(float)
        + 0.4 * is_weekend_order
        + rng.normal(0, 0.5, size=n_rows)
    )
    prob = 1 / (1 + np.exp(-logit))
    is_fraud = rng.binomial(1, prob)

    return pd.DataFrame({
        "order_id": [f"ORD-{start_order_id + i}" for i in range(n_rows)],
        "customer_id": customer_ids,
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
        "is_fraud": is_fraud,
    })


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate synthetic return-fraud dataset.")
    parser.add_argument("--rows", type=int, default=8000)
    parser.add_argument("--customers", type=int, default=2000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, default=PROJECT_ROOT / "data" / "returns_data.csv")
    args = parser.parse_args()

    args.out.parent.mkdir(parents=True, exist_ok=True)
    df = generate_dataset(n_rows=args.rows, n_customers=args.customers, seed=args.seed)
    df.to_csv(args.out, index=False)
    print(f"Saved {len(df)} rows to {args.out} | Fraud rate: {df['is_fraud'].mean():.2%}")


if __name__ == "__main__":
    main()
