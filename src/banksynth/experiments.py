"""Run (experiment x model x seed) and collect results.

Protocol, for each run:
1. fit the pipeline on TRAIN;
2. choose the decision threshold on VALIDATION (target false positive rate);
3. evaluate once on TEST with that threshold;
4. measure FPR per sensitive group on TEST (fairness).
"""

from __future__ import annotations

import time

import numpy as np
import pandas as pd

from banksynth.data.load import categorical_columns, numerical_columns
from banksynth.data.split import Split
from banksynth.evaluation.metrics import (
    bootstrap_ci,
    classification_report_at,
    fpr_by_group,
    fpr_ratio,
    threshold_at_fpr,
)
from banksynth.models.baselines import build_pipeline


def run_all(split: Split, cfg: dict, log=print) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (one row per run, summary with mean/std and bootstrap CI)."""
    data_cfg, eval_cfg = cfg["data"], cfg["evaluation"]
    target, time_col = data_cfg["target"], data_cfg["time_column"]
    exclude = [target, time_col]
    numerical = numerical_columns(split.train, exclude=exclude)
    categorical = categorical_columns(split.train, exclude=exclude)
    features = numerical + categorical

    X_tr, y_tr = split.train[features], split.train[target].to_numpy()
    X_va, y_va = split.valid[features], split.valid[target].to_numpy()
    X_te, y_te = split.test[features], split.test[target].to_numpy()
    sensitive = data_cfg.get("sensitive_columns", [])

    rows, ci_rows = [], []
    for experiment in cfg["experiments"]:
        for model in cfg["models"]:
            for seed in eval_cfg["seeds"]:
                t0 = time.perf_counter()
                pipe = build_pipeline(model, experiment, numerical, categorical, y_tr, seed)
                pipe.fit(X_tr, y_tr)
                fit_s = time.perf_counter() - t0

                thr = threshold_at_fpr(y_va, pipe.predict_proba(X_va)[:, 1], eval_cfg["target_fpr"])
                t1 = time.perf_counter()
                s_te = pipe.predict_proba(X_te)[:, 1]
                pred_s = time.perf_counter() - t1

                res = classification_report_at(y_te, s_te, thr)
                for col in sensitive:
                    res[f"fpr_ratio_{col}"] = fpr_ratio(fpr_by_group(y_te, s_te, thr, split.test[col]))
                res.update(experiment=experiment, model=model, seed=seed, threshold=thr,
                           fit_seconds=round(fit_s, 2), predict_seconds=round(pred_s, 3))
                rows.append(res)
                log(f"{experiment:18s} {model:8s} seed={seed}  PR-AUC={res['pr_auc']:.4f}  "
                    f"recall@{eval_cfg['target_fpr']:.0%}FPR={res['recall']:.4f}  ({fit_s:.1f}s)")

                if seed == eval_cfg["seeds"][0] and eval_cfg.get("n_bootstrap", 0) > 0:
                    lo, hi = bootstrap_ci(y_te, s_te, n_bootstrap=eval_cfg["n_bootstrap"], seed=seed)
                    ci_rows.append({"experiment": experiment, "model": model,
                                    "pr_auc_ci_low": lo, "pr_auc_ci_high": hi})

    runs = pd.DataFrame(rows)
    metric_cols = ["pr_auc", "recall", "precision", "f1", "fpr", "roc_auc"]
    metric_cols += [c for c in runs.columns if c.startswith("fpr_ratio_")]
    summary = runs.groupby(["experiment", "model"])[metric_cols].agg(["mean", "std"])
    summary.columns = [f"{m}_{s}" for m, s in summary.columns]
    summary = summary.reset_index()
    if ci_rows:
        summary = summary.merge(pd.DataFrame(ci_rows), on=["experiment", "model"], how="left")
    return runs, summary.round(4)


def format_summary(summary: pd.DataFrame) -> pd.DataFrame:
    """Human-readable table: 'mean ± std' strings for the main metrics."""
    out = summary[["experiment", "model"]].copy()
    for m in ["pr_auc", "recall", "precision"]:
        out[m] = [f"{a:.4f} ± {b:.4f}" if not np.isnan(b) else f"{a:.4f}"
                  for a, b in zip(summary[f"{m}_mean"], summary[f"{m}_std"])]
    if "pr_auc_ci_low" in summary:
        out["pr_auc_95%_ci (seed 0)"] = [f"[{lo:.4f}, {hi:.4f}]" for lo, hi in
                                          zip(summary["pr_auc_ci_low"], summary["pr_auc_ci_high"])]
    return out
