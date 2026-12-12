import numpy as np
import pandas as pd

from banksynth.evaluation.metrics import (
    bootstrap_ci,
    classification_report_at,
    fpr_by_group,
    fpr_ratio,
    threshold_at_fpr,
)


def test_threshold_respects_target_fpr():
    rng = np.random.default_rng(0)
    y = np.r_[np.zeros(10_000, int), np.ones(100, int)]
    s = np.r_[rng.random(10_000), rng.random(100) + 0.5]
    thr = threshold_at_fpr(y, s, 0.05)
    fpr = classification_report_at(y, s, thr)["fpr"]
    assert fpr <= 0.05


def test_perfect_scores():
    y = np.array([0, 0, 0, 1, 1])
    s = np.array([0.1, 0.2, 0.3, 0.9, 0.95])
    r = classification_report_at(y, s, 0.5)
    assert r["pr_auc"] == 1.0 and r["recall"] == 1.0 and r["fp"] == 0


def test_bootstrap_ci_contains_point_estimate():
    rng = np.random.default_rng(1)
    y = np.r_[np.zeros(2000, int), np.ones(50, int)]
    s = np.r_[rng.normal(0, 1, 2000), rng.normal(1.5, 1, 50)]
    from sklearn.metrics import average_precision_score
    lo, hi = bootstrap_ci(y, s, n_bootstrap=200)
    assert lo <= average_precision_score(y, s) <= hi


def test_fpr_by_group_and_ratio():
    y = np.zeros(400, int)
    s = np.r_[np.full(200, 0.9), np.full(100, 0.9), np.full(100, 0.1)]
    g = pd.Series(["young"] * 200 + ["old"] * 200)
    table = fpr_by_group(y, s, 0.5, g).set_index("group")
    assert table.loc["young", "fpr"] == 1.0
    assert table.loc["old", "fpr"] == 0.5
    assert fpr_ratio(table.reset_index()) == 0.5
