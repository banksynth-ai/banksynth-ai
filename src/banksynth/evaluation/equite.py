"""Équité par âge : ratio FPR min / FPR max (1 = parfaitement égal)."""

from __future__ import annotations

import numpy as np
import pandas as pd

from banksynth.evaluation.metrics import fpr_by_group, fpr_ratio

AGE_PIVOT = 50  # deux groupes, comme dans l'article BAF


def groupes_age(age: pd.Series) -> np.ndarray:
    return np.where(np.asarray(age) >= AGE_PIVOT, "50 ans et plus", "moins de 50 ans")


def equite_age(
    y: np.ndarray, scores: np.ndarray, seuil: float, age: pd.Series
) -> tuple[float, pd.DataFrame, pd.DataFrame]:
    """Ratio sur deux groupes, détail des deux groupes, détail par décennie."""
    deux = fpr_by_group(y, scores, seuil, pd.Series(groupes_age(age)))
    decennies = fpr_by_group(y, scores, seuil, pd.Series(np.asarray(age)))
    return fpr_ratio(deux), deux, decennies
