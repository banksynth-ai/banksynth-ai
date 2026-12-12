"""Check the downloaded BAF file, convert it to Parquet and print the split summary.

Usage
-----
    python scripts/prepare_data.py

Run it once after downloading data/raw/Base.csv. It prints the number of rows
and frauds per month: use it to confirm the temporal split in configs/base.yaml.
"""

from __future__ import annotations

import sys

from banksynth.config import load_config, resolve
from banksynth.data.load import load_baf
from banksynth.data.split import temporal_split


def main() -> int:
    cfg = load_config()
    d = cfg["data"]
    raw = resolve(d["raw_path"])
    df = load_baf(raw)
    print(f"Loaded {raw.name}: {len(df):,} rows, {df.shape[1]} columns")
    print(f"Fraud rate: {100 * df[d['target']].mean():.3f} %\n")

    per_month = df.groupby(d["time_column"])[d["target"]].agg(rows="size", frauds="sum")
    per_month["fraud_rate_%"] = (100 * per_month["frauds"] / per_month["rows"]).round(3)
    print("Rows and frauds per month:")
    print(per_month.to_string(), "\n")

    split = temporal_split(df, d["time_column"], d["train_months"], d["valid_months"],
                           d["test_months"], target=d["target"])
    print("Split defined in configs/base.yaml:")
    print(split.summary(d["target"]).to_string(index=False))

    if raw.suffix == ".csv":
        try:
            out = raw.with_suffix(".parquet")
            df.to_parquet(out, index=False)
            print(f"\nSaved {out} (faster to load: set data.raw_path to it in the config).")
        except ImportError:
            print("\npyarrow not installed: Parquet conversion skipped.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
