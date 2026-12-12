"""Temporal train / validation / test split, with leakage checks.

Principle: the model learns on the past (months 0-5), choices are made on the
next month (6) and the final score is measured once on the future (7).
Generators must only ever see the TRAIN split.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd


@dataclass
class Split:
    train: pd.DataFrame
    valid: pd.DataFrame
    test: pd.DataFrame

    def summary(self, target: str) -> pd.DataFrame:
        """Rows, frauds and fraud rate per split (to check before any experiment)."""
        rows = []
        for name, part in (("train", self.train), ("valid", self.valid), ("test", self.test)):
            n_fraud = int(part[target].sum())
            rows.append({
                "split": name,
                "rows": len(part),
                "frauds": n_fraud,
                "fraud_rate_%": round(100 * n_fraud / max(len(part), 1), 3),
            })
        return pd.DataFrame(rows)


def temporal_split(
    df: pd.DataFrame,
    time_column: str,
    train_months: list[int],
    valid_months: list[int],
    test_months: list[int],
    target: str,
    train_negative_fraction: float | None = None,
    seed: int = 0,
) -> Split:
    """Split by month and optionally downsample legitimate rows in TRAIN only."""
    months = [set(train_months), set(valid_months), set(test_months)]
    if months[0] & months[1] or months[0] & months[2] or months[1] & months[2]:
        raise ValueError("Train, validation and test months must not overlap.")
    if max(train_months) >= min(valid_months) or max(valid_months) >= min(test_months):
        raise ValueError("Months must be ordered: train < validation < test.")

    train = df[df[time_column].isin(train_months)]
    valid = df[df[time_column].isin(valid_months)]
    test = df[df[time_column].isin(test_months)]

    if train_negative_fraction is not None:
        if not 0 < train_negative_fraction <= 1:
            raise ValueError("train_negative_fraction must be in (0, 1].")
        rng = np.random.default_rng(seed)
        neg_idx = train.index[train[target] == 0]
        keep_neg = rng.choice(neg_idx, size=int(len(neg_idx) * train_negative_fraction), replace=False)
        keep = train.index[train[target] == 1].append(pd.Index(keep_neg))
        train = train.loc[keep.sort_values()]

    for name, part in (("train", train), ("valid", valid), ("test", test)):
        if part.empty:
            raise ValueError(f"The {name} split is empty: check the month configuration.")
        if part[target].sum() == 0:
            raise ValueError(f"The {name} split contains no fraud: adjust the months.")

    split = Split(train.copy(), valid.copy(), test.copy())
    assert_no_leakage(split)
    return split


def assert_no_leakage(split: Split) -> None:
    """Fail loudly if any row index appears in two splits."""
    tr, va, te = set(split.train.index), set(split.valid.index), set(split.test.index)
    if tr & va or tr & te or va & te:
        raise AssertionError("Data leakage: the same row appears in several splits.")
