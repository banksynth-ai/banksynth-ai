"""Branchement des quality gates de M1 sur l'API. Données FACTICES."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient
from m3_outils import config_test, parametres_test, petit_detecteur

from api.main import creer_app
from banksynth.data.fake import make_fake_baf
from banksynth.ops.cascade_stub import CascadeStub
from banksynth.ops.gates_m1 import GatesM1, charger_fraudes_train
from banksynth.ops.generation import charger_gates
from banksynth.ops.services import Services


@pytest.fixture(scope="module")
def base_csv(tmp_path_factory):
    chemin = tmp_path_factory.mktemp("baf") / "Base.csv"
    make_fake_baf(n_rows=4000, fraud_rate=0.5, seed=1).to_csv(chemin, index=False)
    return chemin


def test_reference_fraudes_de_train_seulement(base_csv):
    df = make_fake_baf(n_rows=4000, fraud_rate=0.5, seed=1)
    attendu = ((df["fraud_bool"] == 1) & (df["month"] <= 5)).sum()
    assert len(charger_fraudes_train(base_csv)) == attendu
    a, b = GatesM1(base_csv)._reference()
    assert len(a) + len(b) == attendu and abs(len(a) - len(b)) <= 1


def test_sans_donnees_reelles_jamais_accepte(tmp_path):
    verdict, rapport = GatesM1(tmp_path / "absent.csv").evaluer(make_fake_baf(200))
    assert verdict == "non_evalue" and "absent.csv" in rapport["raison"]


def test_trop_peu_de_lignes(base_csv):
    assert GatesM1(base_csv).evaluer(make_fake_baf(20))[0] == "non_evalue"


def test_copie_des_vraies_lignes_rejetee(base_csv):
    gates = GatesM1(base_csv)
    verdict, rapport = gates.evaluer(gates._reference()[0].head(300))
    par_nom = {g["nom"]: g for g in rapport["gates"]}
    assert verdict == "rejete" and len(par_nom) == 5
    assert par_nom["confidentialite"]["passe"] is False


def test_generate_avec_les_gates_de_m1(tmp_path, base_csv):
    cfg = config_test()
    petit_detecteur(cfg).sauvegarder(tmp_path / "detecteur")
    services = Services(parametres_test(tmp_path, cfg), cascade=CascadeStub())
    with TestClient(creer_app(services)) as client:
        client.app.state.gates = GatesM1(base_csv)
        r = client.post("/generate", json={"generateur": "ctgan", "n": 300, "seed": 5})
        suivi = client.get(f"/generate/{r.json()['dataset_id']}").json()
    assert suivi["verdict"] in {"accepte", "rejete"}, suivi["rapport"]
    assert suivi["rapport"]["statut"] == "mesuré" and len(suivi["rapport"]["gates"]) == 5
    json.dumps(suivi, allow_nan=False)


def test_branchement_par_variable(monkeypatch):
    monkeypatch.setenv("BANKSYNTH_GATES", "banksynth.ops.gates_m1:GatesM1")
    assert isinstance(charger_gates(), GatesM1)
