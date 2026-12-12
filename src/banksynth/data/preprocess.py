"""Preprocessing fitted on TRAIN only, then applied to validation and test."""

from __future__ import annotations

from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder, StandardScaler


def build_preprocessor(numerical: list[str], categorical: list[str]) -> ColumnTransformer:
    """Scale numeric columns and one-hot encode categorical ones.

    The object is unfitted: it is fitted inside each model pipeline on the
    training data, so validation and test statistics never leak into training.
    BAF encodes some missing values as -1; they are kept as is (tree models
    handle them, and the EDA notebook documents them).
    """
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), numerical),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )
