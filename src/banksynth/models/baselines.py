"""Detectors and rebalancing strategies for the baseline experiments.

Experiments
-----------
E1a_baseline      : no rebalancing.
E1b_class_weight  : frauds weighted more in the loss (simplest answer to imbalance).
E2_smote          : SMOTE oversampling of frauds inside the training pipeline.

Every model is a full pipeline (preprocessing + optional resampling + classifier)
fitted on TRAIN only, so nothing is learned from validation or test.
"""

from __future__ import annotations

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from banksynth.data.preprocess import build_preprocessor

EXPERIMENTS = ("E1a_baseline", "E1b_class_weight", "E2_smote")
MODELS = ("logreg", "hgb", "xgboost")


def _classifier(model: str, experiment: str, y_train: np.ndarray, seed: int):
    weighted = experiment == "E1b_class_weight"
    if model == "logreg":
        return LogisticRegression(
            max_iter=2000,
            class_weight="balanced" if weighted else None,
            random_state=seed,
        )
    if model == "hgb":
        # scikit-learn gradient boosting: no extra dependency, used in tests and CI.
        return HistGradientBoostingClassifier(
            class_weight="balanced" if weighted else None,
            random_state=seed,
        )
    if model == "xgboost":
        try:
            from xgboost import XGBClassifier
        except ImportError as e:
            raise ImportError("xgboost is not installed: pip install xgboost") from e
        n_pos = int(np.sum(y_train == 1))
        n_neg = int(np.sum(y_train == 0))
        return XGBClassifier(
            n_estimators=300,
            learning_rate=0.1,
            max_depth=6,
            subsample=0.8,
            colsample_bytree=0.8,
            tree_method="hist",
            eval_metric="aucpr",
            scale_pos_weight=(n_neg / max(n_pos, 1)) if weighted else 1.0,
            random_state=seed,
            n_jobs=-1,
        )
    raise ValueError(f"Unknown model '{model}'. Choose among {MODELS}.")


def build_pipeline(
    model: str,
    experiment: str,
    numerical: list[str],
    categorical: list[str],
    y_train: np.ndarray,
    seed: int,
):
    """Return an unfitted pipeline for a (model, experiment) pair."""
    if experiment not in EXPERIMENTS:
        raise ValueError(f"Unknown experiment '{experiment}'. Choose among {EXPERIMENTS}.")
    preprocessor = build_preprocessor(numerical, categorical)
    clf = _classifier(model, experiment, np.asarray(y_train), seed)

    if experiment == "E2_smote":
        try:
            from imblearn.over_sampling import SMOTE
            from imblearn.pipeline import Pipeline as ImbPipeline
        except ImportError as e:
            raise ImportError("imbalanced-learn is not installed: pip install imbalanced-learn") from e
        # SMOTE runs after encoding (one-hot columns become continuous in synthetic rows).
        # SMOTE-NC, which handles categorical columns natively, is a possible refinement.
        return ImbPipeline([
            ("prep", preprocessor),
            ("smote", SMOTE(random_state=seed)),
            ("clf", clf),
        ])
    return Pipeline([("prep", preprocessor), ("clf", clf)])
