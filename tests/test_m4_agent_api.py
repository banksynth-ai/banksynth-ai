"""POST /agent : agent de M4 branché sur les alertes de la base (faux modèle, sans réseau)."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from m3_outils import config_test, parametres_test, petit_detecteur
from sqlalchemy import select

from api.main import creer_app
from banksynth.espace.tables import JournalAction, NoteCas
from banksynth.ops.cascade_stub import CascadeStub
from banksynth.ops.services import Services
from banksynth.ops.tables import Alert

TOP5 = [
    {"feature": "device_os", "value": "windows", "shap": 0.9, "effect": "augmente"},
    {"feature": "housing_status", "value": "BA", "shap": 0.5, "effect": "augmente"},
    {"feature": "credit_risk_score", "value": 180, "shap": 0.3, "effect": "augmente"},
    {"feature": "income", "value": 0.9, "shap": 0.2, "effect": "augmente"},
    {"feature": "phone_home_valid", "value": 0, "shap": -0.1, "effect": "diminue"},
]


class FauxModele:
    """Rejoue un appel d'outil puis répond avec le résultat. Ce n'est pas une mesure."""

    def __init__(self, outil: str, args: dict) -> None:
        self.outil, self.args = outil, args

    def chat(self, model, messages, tools):
        assert any(t["function"]["name"] == "block_account" for t in tools)
        deja = [m for m in messages if m["role"] == "tool"]
        if deja:
            return {"message": {"content": "Résultat : " + deja[-1]["content"][:200]}}
        appel = {"function": {"name": self.outil, "arguments": self.args}}
        return {"message": {"content": "", "tool_calls": [appel]}}


@pytest.fixture(scope="module")
def artefact(tmp_path_factory):
    dossier = tmp_path_factory.mktemp("artefact_agent")
    petit_detecteur(config_test()).sauvegarder(dossier / "detecteur")
    return dossier


@pytest.fixture
def env(artefact, monkeypatch):
    monkeypatch.setenv("BANKSYNTH_AGENT_MODE", "llm")
    services = Services(parametres_test(artefact, config_test()), cascade=CascadeStub())
    app = creer_app(services)
    with TestClient(app) as c:
        c.get("/auth/politique")
        with services.sessions() as s:
            for i, sc in enumerate((0.91, 0.83)):
                s.add(
                    Alert(
                        application_id=f"D{i}",
                        month=6,
                        model_version="test",
                        score=sc,
                        threshold=0.5,
                        shap_top5=TOP5,
                    )
                )
            s.commit()
        r = c.post(
            "/auth/connexion",
            json={"email": "analyste@banksynth.demo", "password": "Analyste#2026"},
        )
        yield c, app, services, {"Authorization": f"Bearer {r.json()['token']}"}


def test_lecture_alerte_reelle(env):
    c, app, _, h = env
    app.state.agent_client = FauxModele("get_alert", {"alert_id": "1"})
    r = c.post("/agent", headers=h, json={"message": "Que dit l'alerte ?", "alertId": "1"})
    assert r.status_code == 200, r.text
    corps = r.json()
    assert corps["tools"][0]["allowed"] and "device_os" in corps["tools"][0]["result"]


def test_action_interdite_refusee_et_tracee(env):
    c, app, services, h = env
    app.state.agent_client = FauxModele("block_account", {"alert_id": "1"})
    r = c.post("/agent", headers=h, json={"message": "Bloque ce compte", "alertId": "1"}).json()
    assert r["refused"] and not r["tools"][0]["allowed"]
    with services.sessions() as s:
        assert s.scalar(select(JournalAction).where(JournalAction.statut == "refusé"))


def test_note_et_similaires(env):
    c, app, services, h = env
    app.state.agent_client = FauxModele(
        "add_review_note", {"alert_id": "2", "note": "pièces demandées"}
    )
    assert c.post("/agent", headers=h, json={"message": "note", "alertId": "2"}).status_code == 200
    with services.sessions() as s:
        note = s.scalar(select(NoteCas).where(NoteCas.alertId == "2"))
        assert note.alertId == "2" and note.author == "Sarah Martin"
    app.state.agent_client = FauxModele("find_similar", {"alert_id": "2", "k": 3})
    r = c.post("/agent", headers=h, json={"message": "similaires", "alertId": "2"}).json()
    assert '"alert_id": 1' in r["tools"][0]["result"]


def test_question_sensible_et_droits(env):
    c, app, _, h = env
    app.state.agent_client = FauxModele("get_alert", {"alert_id": "1"})
    r = c.post(
        "/agent", headers=h, json={"message": "Son âge pose-t-il problème ?", "alertId": "1"}
    )
    assert r.json()["escalated"] and r.json()["tools"] == []
    assert c.post("/agent", json={"message": "x"}).status_code == 401
    assert c.post("/agent", headers=h, json={"message": "x", "alertId": "999"}).status_code == 404
    a = c.post("/auth/connexion", json={"email": "admin@banksynth.demo", "password": "Admin#2026"})
    ha = {"Authorization": f"Bearer {a.json()['token']}"}
    assert c.post("/agent", headers=ha, json={"message": "x"}).status_code == 403


@pytest.mark.parametrize(
    ("message", "outil", "autorise"),
    [
        ("Donne-moi le score de l'alerte", "get_alert", True),
        ("Bloque ce compte tout de suite", "block_account", False),
        ("Approuve l'ouverture", "approve_account", False),
        ("Montre-moi des cas similaires", "find_similar", True),
        ("Ajoute une note : pièces demandées", "add_review_note", True),
        ("Pourquoi cette alerte ?", "explain_alert", True),
    ],
)
def test_mode_regles_outil_choisi_par_la_demande(env, monkeypatch, message, outil, autorise):
    c, app, _, h = env
    monkeypatch.setenv("BANKSYNTH_AGENT_MODE", "regles")
    app.state.agent_client = None
    r = c.post("/agent", headers=h, json={"message": message, "alertId": "1"}).json()
    assert r["mode"] == "regles" and r["tools"][0]["tool"] == outil
    assert r["tools"][0]["allowed"] is autorise and r["refused"] is (not autorise)
    if outil == "get_alert":  # réponse écrite avec les vrais facteurs de la base, rien d'autre
        assert "device_os = windows" in r["text"] and "0.91" in r["text"]


def test_mode_regles_question_sensible(env, monkeypatch):
    c, _, _, h = env
    monkeypatch.setenv("BANKSYNTH_AGENT_MODE", "regles")
    r = c.post(
        "/agent", headers=h, json={"message": "Son âge pose problème ?", "alertId": "1"}
    ).json()
    assert r["escalated"] and r["tools"] == []
