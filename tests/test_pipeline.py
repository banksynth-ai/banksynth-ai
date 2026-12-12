"""End-to-end smoke test on fake data (fast, no xgboost needed)."""

import importlib.util

import pytest

from banksynth.config import load_config
from banksynth.data.fake import make_fake_baf
from banksynth.data.split import temporal_split
from banksynth.experiments import run_all


def _cfg(experiments):
    cfg = load_config()
    cfg["models"] = ["logreg", "hgb"]
    cfg["experiments"] = experiments
    cfg["evaluation"]["seeds"] = [0, 1]
    cfg["evaluation"]["n_bootstrap"] = 50
    return cfg


def _split(cfg):
    d = cfg["data"]
    df = make_fake_baf(n_rows=15_000, fraud_rate=0.03, seed=2)
    return temporal_split(df, d["time_column"], d["train_months"], d["valid_months"],
                          d["test_months"], target=d["target"])


def test_baselines_run_end_to_end():
    cfg = _cfg(["E1a_baseline", "E1b_class_weight"])
    runs, summary = run_all(_split(cfg), cfg, log=lambda *_: None)
    assert len(runs) == 2 * 2 * 2  # experiments x models x seeds
    assert runs["pr_auc"].between(0, 1).all()
    assert (runs["fpr"] <= 0.10).all()  # threshold chosen on validation, ~5% on test
    assert {"pr_auc_mean", "pr_auc_std", "pr_auc_ci_low"} <= set(summary.columns)
    assert "fpr_ratio_customer_age" in runs.columns


@pytest.mark.skipif(importlib.util.find_spec("imblearn") is None, reason="imbalanced-learn missing")
def test_smote_runs():
    cfg = _cfg(["E2_smote"])
    runs, _ = run_all(_split(cfg), cfg, log=lambda *_: None)
    assert len(runs) == 4
