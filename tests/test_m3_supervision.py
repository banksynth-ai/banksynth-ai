"""Logs structurés, alertes automatiques et tableau de bord. Données FACTICES."""

from __future__ import annotations

import json
import logging

import pytest
from fastapi.testclient import TestClient
from m3_outils import config_test, demande_json, parametres_test, petit_detecteur

from api.main import creer_app
from banksynth.ops.cascade_stub import CascadeStub
from banksynth.ops.journalisation import FormatJSON, nouvel_id, requete_id
from banksynth.ops.monitoring import JournalAlertes, Mesures
from banksynth.ops.services import Services


@pytest.fixture
def services(tmp_path):
    cfg = config_test()
    petit_detecteur(cfg, seuil=-1.0).sauvegarder(tmp_path / "detecteur")
    return Services(parametres_test(tmp_path, cfg), cascade=CascadeStub())


@pytest.fixture
def client(services):
    with TestClient(creer_app(services)) as c:
        yield c


def _score(client, **entetes):
    corps = {"application_id": "CLIENT-42", "month": 6, "demande": demande_json()}
    return client.post("/score", json=corps, headers=entetes)


def test_identifiant_de_requete(client):
    assert _score(client, **{"X-Request-ID": "essai-1"}).headers["X-Request-ID"] == "essai-1"
    assert len(_score(client).headers["X-Request-ID"]) == 16
    assert nouvel_id("a b\n{}") != "a b\n{}"  # pas d'injection dans les logs


def test_logs_relies_par_identifiant_et_sans_donnees(client):
    lignes = []

    class Capture(logging.Handler):
        def emit(self, record):
            lignes.append(json.loads(FormatJSON().format(record)))

    capture = Capture()
    logging.getLogger("banksynth").addHandler(capture)
    try:
        alerte = _score(client).json()["alert_id"]
        client.post("/explain", json={"alert_id": alerte}, headers={"X-Request-ID": "corr-7"})
    finally:
        logging.getLogger("banksynth").removeHandler(capture)
    liees = {x["source"] for x in lignes if x["requete_id"] == "corr-7"}
    assert liees == {"banksynth.api", "banksynth.acces"}  # métier et accès, même identifiant
    assert "CLIENT-42" not in json.dumps(lignes)
    assert requete_id.get() is None


def test_alerte_puis_retour_normal(client, services):
    services.surveiller_seuils()
    assert not [e for e in services.journal_alertes.evenements() if "service" in e["indicateur"]]
    client.post("/ops/panne", json={"composant": "detecteur", "active": True})
    services.surveiller_seuils()
    services.surveiller_seuils()  # toujours en panne : pas de deuxième alerte
    client.post("/ops/panne", json={"composant": "detecteur", "active": False})
    services.surveiller_seuils()
    evenements = [e for e in client.get("/metrics").json()["evenements"]
                  if e["indicateur"] == "service:detecteur"]
    assert [e["type"] for e in evenements] == ["RETOUR_NORMAL", "ALERTE"]


def test_derive_regroupee_en_une_alerte():
    j = JournalAlertes()
    j.actualiser([{"indicateur": f"psi:v{i}", "valeur": i, "seuil": 0.2} for i in range(1, 9)])
    assert len(j.evenements()) == 1 and j.evenements()[0]["valeur"] == 8


def test_latence_ancienne_hors_fenetre(monkeypatch):
    heure = [0.0]
    monkeypatch.setattr("banksynth.ops.monitoring.time.monotonic", lambda: heure[0])
    m = Mesures()
    m.latence("POST /score", 5000, False)
    heure[0] = 400
    assert m.latences(300) == {} and m.latences()["POST /score"]["n"] == 1


def test_tableau_de_bord(client):
    r = client.get("/dashboard")
    assert r.status_code == 200 and "Journal des alertes" in r.text
