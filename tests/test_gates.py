"""Tests for the M1 quality gates, on fake BAF-shaped data (no real dataset needed)."""

import numpy as np
import pandas as pd
import pytest

from banksynth.models.schema_baf import CATEGORIES, NUMERIQUES, VARIABLES
from banksynth.synthetic.gates import evaluate, privacy, realism, validity


def fake_baf(n: int, seed: int, shift: float = 0.0) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    df = pd.DataFrame({c: rng.normal(0, 1, n) + shift for c in NUMERIQUES})
    df["customer_age"] = rng.integers(18, 90, n).astype(float)
    df["income"] = rng.uniform(0, 1, n)
    for col, allowed in CATEGORIES.items():
        df[col] = rng.choice(allowed, n)
    return df[VARIABLES]


@pytest.fixture(scope="module")
def halves():
    return fake_baf(2_000, seed=1), fake_baf(2_000, seed=2)


def test_validity_flags_unknown_category(halves):
    real_a, _ = halves
    bad = real_a.head(100).copy()
    bad.loc[bad.index[0], "source"] = "FAX"
    gate = validity(bad, real_a)
    assert not gate.passed and gate.value == pytest.approx(0.99)


def test_privacy_rejects_exact_copies(halves):
    real_a, real_b = halves
    copies = real_a.head(50).copy()
    assert not privacy(copies, real_a, real_b).passed


def test_realism_detects_shifted_distribution(halves):
    real_a, _ = halves
    shifted = fake_baf(1_000, seed=3, shift=2.0)
    assert realism(shifted, real_a).value > 0.9


def test_diversity_flags_duplicates(halves):
    real_a, real_b = halves
    dup = pd.concat([real_b.head(10)] * 50, ignore_index=True)
    report = evaluate(dup, real_a, real_b)
    names = {g.name: g for g in report.gates}
    assert not names["diversite"].passed
    assert not report.accepted


def test_good_independent_sample_is_accepted(halves):
    real_a, real_b = halves
    synthetic = fake_baf(2_000, seed=4)
    report = evaluate(synthetic, real_a, real_b)
    names = {g.name: g.passed for g in report.gates}
    assert names["validite"] and names["realisme"] and names["confidentialite"]
    assert list(report.to_frame().columns) == ["gate", "value", "threshold", "passed", "detail"]
