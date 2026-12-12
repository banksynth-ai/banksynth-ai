"""Load the BAF dataset (CSV or Parquet) with compact dtypes."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

# Categorical columns of the BAF "Base" variant (string values).
BAF_CATEGORICAL = ["payment_type", "employment_status", "housing_status", "source", "device_os"]


def load_baf(path: str | Path) -> pd.DataFrame:
    """Load BAF from CSV or Parquet.

    Parquet is much faster: after the first load, run `scripts/prepare_data.py`
    to convert the CSV once.
    """
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(
            f"{path} not found. Download the dataset first (see README, 'Get the data')."
        )
    if path.suffix == ".parquet":
        df = pd.read_parquet(path)
    else:
        df = pd.read_csv(path)
    # Some exports keep an unnamed index column.
    df = df.loc[:, ~df.columns.str.startswith("Unnamed")]
    for col in df.columns:
        if df[col].dtype == object:
            df[col] = df[col].astype("category")
    return df


def categorical_columns(df: pd.DataFrame, exclude: list[str] | None = None) -> list[str]:
    """Columns with a categorical / string dtype."""
    exclude = set(exclude or [])
    return [
        c for c in df.columns
        if c not in exclude and (isinstance(df[c].dtype, pd.CategoricalDtype) or df[c].dtype == object)
    ]


def numerical_columns(df: pd.DataFrame, exclude: list[str] | None = None) -> list[str]:
    """Numeric columns, excluding the ones listed (target, time column...)."""
    exclude = set(exclude or [])
    cats = set(categorical_columns(df))
    return [c for c in df.columns if c not in exclude and c not in cats]
