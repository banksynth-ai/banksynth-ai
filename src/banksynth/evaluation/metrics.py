"""Detection metrics adapted to strong class imbalance.

- PR-AUC (average precision): main metric.
- Recall at a fixed false positive rate (5% in the BAF paper): the threshold
  is chosen on VALIDATION, then applied unchanged to TEST.
- Bootstrap confidence intervals, because the test set contains few frauds.
"""

from __future__ import annotations

from typing import Callable

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, confusion_matrix, roc_auc_score


def threshold_at_fpr(y_true: np.ndarray, scores: np.ndarray, target_fpr: float) -> float:
    """Score threshold such that at most `target_fpr` of legitimate rows are flagged.

    A row is flagged as fraud when score > threshold.
    """
    y_true = np.asarray(y_true)
    neg_scores = np.asarray(scores)[y_true == 0]
    if neg_scores.size == 0:
        raise ValueError("No legitimate rows: cannot compute a false positive rate.")
    return float(np.quantile(neg_scores, 1 - target_fpr, method="higher"))


def classification_report_at(y_true: np.ndarray, scores: np.ndarray, threshold: float) -> dict:
    """Threshold-dependent and threshold-free metrics."""
    y_true = np.asarray(y_true)
    y_pred = (np.asarray(scores) > threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    recall = tp / (tp + fn) if tp + fn else 0.0
    precision = tp / (tp + fp) if tp + fp else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {
        "pr_auc": float(average_precision_score(y_true, scores)),
        "roc_auc": float(roc_auc_score(y_true, scores)),
        "recall": float(recall),
        "precision": float(precision),
        "f1": float(f1),
        "fpr": float(fp / (fp + tn)) if fp + tn else 0.0,
        "tp": int(tp), "fp": int(fp), "fn": int(fn), "tn": int(tn),
    }


def bootstrap_ci(
    y_true: np.ndarray,
    scores: np.ndarray,
    metric: Callable[[np.ndarray, np.ndarray], float] = average_precision_score,
    n_bootstrap: int = 1000,
    alpha: float = 0.05,
    seed: int = 0,
) -> tuple[float, float]:
    """Percentile bootstrap confidence interval of a metric.

    Resamples are stratified (frauds and legitimate rows resampled separately)
    so every resample keeps the same number of frauds.
    """
    y_true, scores = np.asarray(y_true), np.asarray(scores)
    rng = np.random.default_rng(seed)
    pos, neg = np.flatnonzero(y_true == 1), np.flatnonzero(y_true == 0)
    values = np.empty(n_bootstrap)
    for i in range(n_bootstrap):
        idx = np.concatenate([rng.choice(pos, pos.size), rng.choice(neg, neg.size)])
        values[i] = metric(y_true[idx], scores[idx])
    return float(np.quantile(values, alpha / 2)), float(np.quantile(values, 1 - alpha / 2))


def fpr_by_group(
    y_true: np.ndarray, scores: np.ndarray, threshold: float, groups: pd.Series
) -> pd.DataFrame:
    """False positive rate per group (fairness: predictive equality).

    In account-opening fraud, a false positive means a legitimate applicant is
    refused or delayed, so FPR gaps between age groups matter.
    """
    df = pd.DataFrame({
        "y": np.asarray(y_true),
        "flag": (np.asarray(scores) > threshold).astype(int),
        "group": np.asarray(groups),
    })
    legit = df[df["y"] == 0]
    out = legit.groupby("group", observed=True)["flag"].agg(["mean", "size"])
    return out.rename(columns={"mean": "fpr", "size": "n_legit"}).reset_index()


def fpr_ratio(fpr_table: pd.DataFrame, min_size: int = 100) -> float:
    """min(FPR) / max(FPR) over groups with enough rows. 1 = perfectly equal."""
    t = fpr_table[fpr_table["n_legit"] >= min_size]
    if t.empty or t["fpr"].max() == 0:
        return float("nan")
    return float(t["fpr"].min() / t["fpr"].max())
