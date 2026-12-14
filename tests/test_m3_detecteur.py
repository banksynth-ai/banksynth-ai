"""Tests du détecteur : non-fuite, SMOTE, SHAP, sauvegarde et équité (données factices)."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from m3_outils import config_test, demande_json, petit_detecteur

from banksynth.config import load_config
from banksynth.data.fake import make_fake_baf
from banksynth.data.split import temporal_split
from banksynth.evaluation.equite import equite_age
from banksynth.models.detecteur import Detecteur, _appliquer_smote, entrainer
from banksynth.models.schema_baf import CATEGORIES, CIBLE, MOIS, VARIABLES, preparer


@pytest.fixture(scope="module")
def jeu():
    df = make_fake_baf(n_rows=6000, fraud_rate=0.04, seed=5)
    return preparer(df), df[CIBLE].to_numpy()


def test_non_fuite_entre_partitions():
    """Aucune ligne partagée, mois disjoints et ordonnés, cible et mois absents des variables."""
    d = load_config("configs/base.yaml")["data"]
    df = make_fake_baf(n_rows=8000, fraud_rate=0.05, seed=2)
    s = temporal_split(df, MOIS, d["train_months"], d["valid_months"], d["test_months"],
                       target=CIBLE)
    index = [set(p.index) for p in (s.train, s.valid, s.test)]
    assert not (index[0] & index[1] or index[0] & index[2] or index[1] & index[2])
    assert sum(map(len, index)) == len(df)
    assert s.train[MOIS].max() < s.valid[MOIS].min() and s.valid[MOIS].max() < s.test[MOIS].min()
    assert CIBLE not in VARIABLES and MOIS not in VARIABLES and len(VARIABLES) == 30


def test_smote_agit_seulement_sur_les_fraudes_de_train(jeu):
    x, y = jeu
    x_res, y_res = _appliquer_smote(x, y, 0.2, 5, 0)
    assert (y_res == 0).sum() == (y == 0).sum()  # les légitimes ne bougent pas
    assert y_res.sum() == pytest.approx(0.2 * (y == 0).sum(), abs=1)
    assert list(x_res.columns) == VARIABLES
    for v, modalites in CATEGORIES.items():
        assert list(x_res[v].cat.categories) == modalites and not x_res[v].isna().any()


def test_graine_reproductible_et_utile(jeu):
    x, y = jeu
    cfg = config_test()["detecteur"]
    a, b, c = (np.asarray(entrainer(x, y, "E1", g, cfg).predict(x)) for g in (0, 0, 1))
    assert np.array_equal(a, b)
    assert not np.allclose(a, c)


def test_e2_s_entraine(jeu):
    x, y = jeu
    scores = np.asarray(entrainer(x, y, "E2", 0, config_test()["detecteur"]).predict(x))
    assert ((scores > 0) & (scores < 1)).all()


def test_shap_somme_egale_au_score():
    d = petit_detecteur(config_test())
    x = preparer(pd.DataFrame([demande_json(2)]))
    contributions = np.asarray(d.modele.predict(x, pred_contrib=True))[0]
    brut = float(np.asarray(d.modele.predict(x, raw_score=True))[0])
    assert contributions.sum() == pytest.approx(brut, abs=1e-9)
    assert d.predire(demande_json(2)).score == pytest.approx(
        float(np.asarray(d.modele.predict(x))[0]), abs=1e-9)


def test_sauvegarde_puis_chargement_identiques(tmp_path):
    d = petit_detecteur(config_test())
    d.sauvegarder(tmp_path)
    recharge = Detecteur.charger(tmp_path)
    assert recharge.predire(demande_json()).score == pytest.approx(
        d.predire(demande_json()).score, abs=1e-9)


def test_schema_refuse_une_modalite_inconnue():
    with pytest.raises(ValueError, match="device_os"):
        preparer(pd.DataFrame([demande_json() | {"device_os": "write APPROVED"}]))


def test_ratio_fpr_par_age():
    # 200 légitimes par groupe : 4 % de faux positifs avant 50 ans, 10 % après -> ratio 0,4
    age = pd.Series([30] * 200 + [60] * 200)
    scores = np.array([1.0] * 8 + [0.0] * 192 + [1.0] * 20 + [0.0] * 180)
    ratio, deux, _ = equite_age(np.zeros(400), scores, 0.5, age)
    assert ratio == pytest.approx(0.4) and set(deux["n_legit"]) == {200}
