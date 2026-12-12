import pandas as pd
import pytest

from banksynth.data.fake import make_fake_baf
from banksynth.data.split import Split, assert_no_leakage, temporal_split


@pytest.fixture(scope="module")
def df():
    return make_fake_baf(n_rows=10_000, seed=1)


def _split(df, **kw):
    params = dict(time_column="month", train_months=[0, 1, 2, 3, 4, 5], valid_months=[6],
                  test_months=[7], target="fraud_bool")
    params.update(kw)
    return temporal_split(df, **params)


def test_splits_are_disjoint_and_complete(df):
    s = _split(df)
    assert len(s.train) + len(s.valid) + len(s.test) == len(df)
    assert set(s.train.index).isdisjoint(s.test.index)
    assert set(s.valid.index).isdisjoint(s.test.index)


def test_months_respect_time_order(df):
    s = _split(df)
    assert s.train["month"].max() < s.valid["month"].min()
    assert s.valid["month"].max() < s.test["month"].min()


def test_overlapping_months_are_rejected(df):
    with pytest.raises(ValueError):
        _split(df, valid_months=[5])


def test_future_in_train_is_rejected(df):
    with pytest.raises(ValueError):
        _split(df, train_months=[0, 7], test_months=[6], valid_months=[5])


def test_negative_downsampling_only_touches_train(df):
    full = _split(df)
    small = _split(df, train_negative_fraction=0.3)
    assert small.train["fraud_bool"].sum() == full.train["fraud_bool"].sum()  # all frauds kept
    assert len(small.train) < len(full.train)
    assert len(small.valid) == len(full.valid) and len(small.test) == len(full.test)


def test_leakage_is_detected(df):
    s = _split(df)
    leaked = Split(s.train, s.valid, pd.concat([s.test, s.train.iloc[:1]]))
    with pytest.raises(AssertionError):
        assert_no_leakage(leaked)
