"""Fake BAF-like data, for development and tests without the real 1M-row file.

The values are random and only mimic the column names, types and class
imbalance of BAF. NEVER report results computed on this data.
"""

from __future__ import annotations

import numpy as np
import pandas as pd


def make_fake_baf(n_rows: int = 20_000, fraud_rate: float = 0.011, seed: int = 0) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    y = (rng.random(n_rows) < fraud_rate).astype(int)
    # A few columns carry a weak signal so that models learn something.
    shift = y * 1.0
    df = pd.DataFrame({
        "fraud_bool": y,
        "income": rng.choice(np.round(np.arange(0.1, 1.0, 0.1), 1), n_rows),
        "name_email_similarity": np.clip(rng.normal(0.5 - 0.15 * shift, 0.25), 0, 1),
        "prev_address_months_count": np.where(rng.random(n_rows) < 0.7, -1, rng.integers(0, 300, n_rows)),
        "current_address_months_count": rng.integers(0, 400, n_rows),
        "customer_age": rng.choice([10, 20, 30, 40, 50, 60, 70, 80, 90], n_rows,
                                   p=[0.02, 0.22, 0.27, 0.22, 0.15, 0.08, 0.02, 0.01, 0.01]),
        "days_since_request": np.abs(rng.exponential(1.0, n_rows)),
        "intended_balcon_amount": rng.normal(8, 20, n_rows),
        "payment_type": rng.choice(["AA", "AB", "AC", "AD", "AE"], n_rows),
        "zip_count_4w": rng.integers(1, 6000, n_rows),
        "velocity_6h": np.abs(rng.normal(5600, 3000, n_rows)),
        "velocity_24h": np.abs(rng.normal(4700, 1500, n_rows)),
        "velocity_4w": np.abs(rng.normal(4800, 900, n_rows)),
        "bank_branch_count_8w": rng.integers(0, 2400, n_rows),
        "date_of_birth_distinct_emails_4w": rng.integers(0, 40, n_rows),
        "employment_status": rng.choice(["CA", "CB", "CC", "CD", "CE", "CF", "CG"], n_rows),
        "credit_risk_score": rng.normal(130 + 40 * shift, 70),
        "email_is_free": rng.integers(0, 2, n_rows),
        "housing_status": rng.choice(["BA", "BB", "BC", "BD", "BE", "BF", "BG"], n_rows),
        "phone_home_valid": rng.integers(0, 2, n_rows),
        "phone_mobile_valid": rng.integers(0, 2, n_rows),
        "bank_months_count": rng.integers(-1, 33, n_rows),
        "has_other_cards": rng.integers(0, 2, n_rows),
        "proposed_credit_limit": rng.choice([200, 500, 1000, 1500, 2000], n_rows),
        "foreign_request": (rng.random(n_rows) < 0.03 + 0.1 * shift).astype(int),
        "source": rng.choice(["INTERNET", "TELEAPP"], n_rows, p=[0.99, 0.01]),
        "session_length_in_minutes": np.abs(rng.normal(7, 8, n_rows)),
        "device_os": rng.choice(["windows", "linux", "macintosh", "x11", "other"], n_rows),
        "keep_alive_session": rng.integers(0, 2, n_rows),
        "device_distinct_emails_8w": rng.integers(0, 3, n_rows),
        "device_fraud_count": np.zeros(n_rows, dtype=int),
        "month": rng.integers(0, 8, n_rows),
    })
    for col in ["payment_type", "employment_status", "housing_status", "source", "device_os"]:
        df[col] = df[col].astype("category")
    return df
