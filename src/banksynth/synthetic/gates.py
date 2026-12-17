"""Quality gates (M1): a synthetic fraud set is used only if every gate passes.

Gates, as written in the dossier (section 10 and the table of section 08):
- validity     : every row has valid types, bounds and categories (100 % required);
- fidelity     : KS, Wasserstein and correlation gap must stay within 1.5 x the gap between
                 the calibration real samples (months 0-5 vs month 6);
- realism      : a classifier real-vs-synthetic must reach AUC <= 0.65;
- diversity    : duplicates < 1 % and every category present;
- privacy      : no exact copy of a real row, and the median distance to the closest real
                 row (DCR) must be at least the real-vs-real DCR;
- utility      : gain in recall at 5 % FPR from adding synthetic frauds (TSTR-style protocol)
                 must exceed the standard deviation across seeds;
- equity       : FPR ratio across age bands of the LightGBM detector >= 0.33.

Calibration (dossier section 08): real_a = months 0-5 (training), real_b = month 6
(validation). Month 7 is never used by a gate.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from scipy.stats import ks_2samp, wasserstein_distance
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.model_selection import cross_val_predict
from sklearn.metrics import roc_auc_score
from sklearn.neighbors import NearestNeighbors
from sklearn.preprocessing import StandardScaler

from banksynth.models.schema_baf import CATEGORIES, NUMERIQUES, VARIABLES

REALISM_AUC_MAX = 0.65
FIDELITY_FACTOR = 1.5
DUPLICATE_MAX = 0.01


@dataclass
class Gate:
    name: str
    value: float
    threshold: str
    passed: bool
    detail: str = ""


@dataclass
class GateReport:
    gates: list[Gate] = field(default_factory=list)

    @property
    def accepted(self) -> bool:
        return all(g.passed for g in self.gates)

    def to_frame(self) -> pd.DataFrame:
        return pd.DataFrame(
            [{"gate": g.name, "value": g.value, "threshold": g.threshold,
              "passed": g.passed, "detail": g.detail} for g in self.gates]
        )


def _features(df: pd.DataFrame) -> pd.DataFrame:
    return df[VARIABLES].copy()


def _correlation_gap(a: pd.DataFrame, b: pd.DataFrame) -> float:
    ca = a[NUMERIQUES].corr().to_numpy()
    cb = b[NUMERIQUES].corr().to_numpy()
    return float(np.nanmax(np.abs(ca - cb)))


BOUNDS_MARGIN = 0.25  # share of the real range added on each side, so tails are not over-penalised


def validity(synthetic: pd.DataFrame, real: pd.DataFrame, margin: float = BOUNDS_MARGIN) -> Gate:
    """Share of rows with no NaN, numeric values inside the real range (+ margin), known categories.

    The margin is a stated choice: strict min/max bounds reject plausible tail values of a good
    generator. Domain bounds (e.g. non-negative counts) should be added once the data dictionary
    is checked (EDA task).
    """
    syn = _features(synthetic)
    ok = pd.Series(True, index=syn.index)
    ok &= syn[VARIABLES].notna().all(axis=1)
    for col in NUMERIQUES:
        lo, hi = real[col].min(), real[col].max()
        pad = margin * (hi - lo)
        ok &= syn[col].between(lo - pad, hi + pad)
    for col, allowed in CATEGORIES.items():
        ok &= syn[col].astype(str).isin(allowed)
    share = float(ok.mean()) if len(ok) else 0.0
    return Gate("validite", share, "= 100 %", share == 1.0, f"{int((~ok).sum())} lignes invalides")


def fidelity(synthetic: pd.DataFrame, real_a: pd.DataFrame, real_b: pd.DataFrame) -> Gate:
    """Gap to real data (KS, Wasserstein, correlations) vs the gap between two real halves."""

    def gap(x: pd.DataFrame, y: pd.DataFrame) -> float:
        ks = [ks_2samp(x[c], y[c]).statistic for c in NUMERIQUES]
        wd = [
            wasserstein_distance(x[c], y[c]) / (real_a[c].std() or 1.0) for c in NUMERIQUES
        ]
        return float(max(np.mean(ks), np.mean(wd), _correlation_gap(x, y)))

    reference = gap(real_a, real_b)
    observed = gap(_features(synthetic), real_a)
    limit = FIDELITY_FACTOR * max(reference, 1e-9)
    return Gate(
        "fidelite", observed, f"<= {FIDELITY_FACTOR} x ecart reel-reel ({limit:.3f})",
        observed <= limit, f"reference reel-reel = {reference:.3f}",
    )


def realism(synthetic: pd.DataFrame, real: pd.DataFrame, seed: int = 0) -> Gate:
    """Cross-validated AUC of a classifier that separates real rows from synthetic ones."""
    x = pd.concat([_features(real), _features(synthetic)], ignore_index=True)
    x = pd.get_dummies(x, columns=list(CATEGORIES), dtype=float)
    y = np.r_[np.zeros(len(real)), np.ones(len(synthetic))]
    proba = cross_val_predict(
        HistGradientBoostingClassifier(random_state=seed), x.to_numpy(), y,
        cv=5, method="predict_proba",
    )[:, 1]
    auc = float(roc_auc_score(y, proba))
    return Gate("realisme", auc, f"<= {REALISM_AUC_MAX}", auc <= REALISM_AUC_MAX)


def diversity(synthetic: pd.DataFrame, real: pd.DataFrame) -> Gate:
    """Share of duplicated rows, and whether every category of the real data appears."""
    syn = _features(synthetic)
    dup = float(syn.duplicated().mean()) if len(syn) else 1.0
    missing = [
        f"{c}={v}" for c in CATEGORIES
        for v in set(real[c].astype(str)) - set(syn[c].astype(str))
    ]
    passed = dup < DUPLICATE_MAX and not missing
    return Gate(
        "diversite", dup, f"< {DUPLICATE_MAX:.0%} doublons, aucune categorie absente", passed,
        f"categories absentes : {missing}" if missing else "",
    )


def _scaled_numeric(df: pd.DataFrame, scaler: StandardScaler) -> np.ndarray:
    return scaler.transform(df[NUMERIQUES].to_numpy(dtype=float))


def privacy(
    synthetic: pd.DataFrame, real_a: pd.DataFrame, real_b: pd.DataFrame,
    sample: int = 5_000, seed: int = 0,
) -> Gate:
    """Exact copies must be zero, and DCR must not fall below the real-vs-real reference."""
    syn = _features(synthetic)
    rng = np.random.default_rng(seed)
    key = lambda d: d.astype(str).agg("|".join, axis=1)  # noqa: E731
    real_keys = set(key(_features(real_a))) | set(key(_features(real_b)))
    copies = int(key(syn).isin(real_keys).sum())

    scaler = StandardScaler().fit(real_a[NUMERIQUES].to_numpy(dtype=float))

    def sub(df: pd.DataFrame) -> pd.DataFrame:
        return df.iloc[rng.choice(len(df), min(sample, len(df)), replace=False)]

    nn = NearestNeighbors(n_neighbors=1).fit(_scaled_numeric(real_a, scaler))
    dcr_syn = float(np.median(nn.kneighbors(_scaled_numeric(sub(syn), scaler))[0]))
    dcr_ref = float(np.median(nn.kneighbors(_scaled_numeric(sub(real_b), scaler))[0]))
    passed = copies == 0 and dcr_syn >= dcr_ref
    return Gate(
        "confidentialite", dcr_syn, f">= DCR reel-reel ({dcr_ref:.3f}) et zero copie",
        passed, f"copies exactes : {copies}",
    )


EQUITY_RATIO_MIN = 0.33


def utility(recall_with_synthetic: list[float], recall_baseline: list[float]) -> Gate:
    """Mean recall gain over seeds, compared to the seed-to-seed standard deviation.

    Inputs are recall values at 5 % FPR, one per seed, for the detector trained with and
    without the accepted synthetic frauds (same seeds, same data, same threshold).
    """
    with_s = np.asarray(recall_with_synthetic, dtype=float)
    base = np.asarray(recall_baseline, dtype=float)
    if len(with_s) < 2 or len(with_s) != len(base):
        raise ValueError("au moins 2 graines, et autant de valeurs avec et sans synthetique")
    gain = float(with_s.mean() - base.mean())
    spread = float(with_s.std(ddof=1))
    return Gate(
        "utilite", gain, f"> ecart-type entre graines ({spread:.4f})", gain > spread,
        f"rappel moyen : {with_s.mean():.4f} avec / {base.mean():.4f} sans",
    )


def equity(fpr_ratio: float, minimum: float = EQUITY_RATIO_MIN) -> Gate:
    """FPR ratio across age bands of the detector, from the fairness analysis (not computed here)."""
    return Gate(
        "equite", float(fpr_ratio), f">= {minimum}", float(fpr_ratio) >= minimum,
        "ratio FPR par tranche d'age (min/max), calcule par M3",
    )


def calibration_split(df: pd.DataFrame, month_col: str = "month") -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (months 0-5, month 6). Month 7 is excluded on purpose."""
    real_a = df[df[month_col].between(0, 5)]
    real_b = df[df[month_col] == 6]
    if real_a.empty or real_b.empty:
        raise ValueError("calibration impossible : il faut des lignes des mois 0-5 et du mois 6")
    return real_a, real_b


def evaluate(
    synthetic: pd.DataFrame, real_a: pd.DataFrame, real_b: pd.DataFrame, seed: int = 0,
) -> GateReport:
    """Run every gate. `real_a` and `real_b` are two disjoint halves of the training months."""
    report = GateReport()
    report.gates.append(validity(synthetic, real_a))
    report.gates.append(fidelity(synthetic, real_a, real_b))
    report.gates.append(realism(synthetic, real_a, seed=seed))
    report.gates.append(diversity(synthetic, real_a))
    report.gates.append(privacy(synthetic, real_a, real_b, seed=seed))
    return report
