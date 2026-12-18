"""Espace collaborateurs (M4) : connexion, verrouillage, lien de réinitialisation, rôles, emails.

SMTP n'est pas configuré pendant les tests : les emails sont tracés en « non_configure ».
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from m3_outils import config_test, parametres_test, petit_detecteur
from sqlalchemy import select

from api.main import creer_app
from banksynth.espace.courriel import ConfigSmtp, Messagerie
from banksynth.espace.tables import Courriel, Jeton
from banksynth.ops.cascade_stub import CascadeStub
from banksynth.ops.services import Services

MDP = {
    "analyste@banksynth.demo": "Analyste#2026",
    "superviseur@banksynth.demo": "Superviseur#2026",
    "auditeur@banksynth.demo": "Auditeur#2026",
    "admin@banksynth.demo": "Admin#2026",
}


@pytest.fixture(scope="module")
def artefact(tmp_path_factory):
    dossier = tmp_path_factory.mktemp("artefact_m4")
    petit_detecteur(config_test()).sauvegarder(dossier / "detecteur")
    return dossier


@pytest.fixture
def services(artefact):
    return Services(parametres_test(artefact, config_test()), cascade=CascadeStub())


@pytest.fixture
def client(services):
    app = creer_app(services)
    with TestClient(app) as c:
        c.get("/auth/politique")  # crée les tables et les comptes
        app.state.messagerie = Messagerie(
            services.sessions, ConfigSmtp("", 0, "", "", "test", "http://console.test")
        )
        yield c


def entete(client, email):
    r = client.post("/auth/connexion", json={"email": email, "password": MDP[email]})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def courriels(services, type_=None):
    with services.sessions() as s:
        q = select(Courriel)
        if type_:
            q = q.where(Courriel.type == type_)
        return list(s.scalars(q))


def test_connexion_et_profil(client):
    h = entete(client, "analyste@banksynth.demo")
    moi = client.get("/auth/moi", headers=h).json()["user"]
    assert moi["role"] == "analyst" and moi["name"] == "Sarah Martin"
    assert "hash" not in str(moi).lower()
    r = client.patch(
        "/auth/moi",
        headers=h,
        json={"phone": "+33 6 00 00 00 00", "photo": "data:image/jpeg;base64,AA"},
    )
    assert r.json()["phone"] == "+33 6 00 00 00 00" and r.json()["photo"].startswith("data:image/")
    assert client.patch("/auth/moi", headers=h, json={"photo": ""}).json()["photo"] is None
    assert client.post("/auth/deconnexion", headers=h).status_code == 204
    assert client.get("/auth/moi", headers=h).status_code == 401


def test_sans_jeton_refuse(client):
    assert client.get("/reclamations").status_code == 401
    assert (
        client.get("/admin/utilisateurs", headers={"Authorization": "Bearer faux"}).status_code
        == 401
    )


def test_verrouillage_apres_trois_echecs_et_email(client, services):
    for _ in range(3):
        r = client.post(
            "/auth/connexion", json={"email": "analyste@banksynth.demo", "password": "faux"}
        )
        assert r.status_code == 401
    assert r.json()["detail"]["raison"] == "locked"
    r = client.post(
        "/auth/connexion", json={"email": "analyste@banksynth.demo", "password": "Analyste#2026"}
    )
    assert r.json()["detail"]["raison"] == "locked"
    assert [c.destinataire for c in courriels(services, "verrouillage")] == [
        "analyste@banksynth.demo"
    ]
    assert courriels(services, "alerte_admin")[0].destinataire == "admin@banksynth.demo"


def test_mot_de_passe_oublie_par_lien_email(client, services):
    inconnu = client.post("/auth/mot-de-passe-oublie", json={"email": "personne@banque.fr"})
    connu = client.post("/auth/mot-de-passe-oublie", json={"email": "Superviseur@banksynth.demo"})
    assert inconnu.status_code == connu.status_code == 202 and inconnu.json() == connu.json()
    envoi = courriels(services, "reinitialisation")
    assert len(envoi) == 1 and envoi[0].destinataire == "superviseur@banksynth.demo"
    assert envoi[0].statut == "non_configure"
    # Le jeton en clair n'est jamais stocké : l'administrateur en crée un et le reçoit (sans SMTP).
    admin = entete(client, "admin@banksynth.demo")
    lien = client.post("/admin/utilisateurs/U2/reinitialiser", headers=admin).json()["link"]
    jeton = lien.split("token=")[1]
    with services.sessions() as s:
        assert (
            s.scalar(
                select(Jeton).where(Jeton.type == "reinit", Jeton.utilise_le.is_(None))
            ).empreinte
            != jeton
        )
    assert client.get(f"/auth/lien/{jeton}").json()["email"] == "superviseur@banksynth.demo"
    faible = client.post("/auth/reinitialiser", json={"token": jeton, "password": "court"})
    assert faible.status_code == 422
    ok = client.post("/auth/reinitialiser", json={"token": jeton, "password": "Nouveau#Mdp2026"})
    assert ok.status_code == 200
    assert (
        client.post(
            "/auth/reinitialiser", json={"token": jeton, "password": "Autre#Mdp20260"}
        ).status_code
        == 400
    )
    r = client.post(
        "/auth/connexion",
        json={"email": "superviseur@banksynth.demo", "password": "Nouveau#Mdp2026"},
    )
    assert r.status_code == 200


def test_roles_et_separation_des_taches(client):
    analyste = entete(client, "analyste@banksynth.demo")
    auditeur = entete(client, "auditeur@banksynth.demo")
    admin = entete(client, "admin@banksynth.demo")
    assert client.get("/admin/utilisateurs", headers=analyste).status_code == 403
    assert (
        client.get("/reclamations", headers=admin).status_code == 403
    )  # la DSI ne voit pas les clients
    assert (
        client.post(
            "/escalades", headers=auditeur, json={"alertId": "T1", "reason": "lecture seule"}
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/annonces", headers=analyste, json={"title": "Test", "body": "Texte"}
        ).status_code
        == 403
    )


def test_reclamation_relie_analyste_superviseur_auditeur(client, services):
    analyste = entete(client, "analyste@banksynth.demo")
    sup = entete(client, "superviseur@banksynth.demo")
    aud = entete(client, "auditeur@banksynth.demo")
    corps = {
        "alertId": "T07",
        "customer": "Client · D-1",
        "channel": "telephone",
        "reason": "Le client conteste le refus.",
        "due": "2026-12-30",
        "owner": "Karim Haddad",
    }
    r = client.post("/reclamations", headers=analyste, json=corps)
    assert r.status_code == 201 and r.json()["owner"] == "—"  # l'analyste n'attribue pas
    ident = r.json()["id"]
    assert any(
        n["title"].startswith("Nouvelle réclamation")
        for n in client.get("/notifications", headers=sup).json()
    )
    assert courriels(services, "reclamation")[0].destinataire == "superviseur@banksynth.demo"
    # L'analyste ne peut pas clore ; le superviseur clôt, l'analyste est prévenue.
    client.patch(f"/reclamations/{ident}", headers=analyste, json={"status": "acceptee"})
    assert (
        next(x for x in client.get("/reclamations", headers=sup).json() if x["id"] == ident)[
            "status"
        ]
        == "nouvelle"
    )
    r = client.patch(
        f"/reclamations/{ident}",
        headers=sup,
        json={"status": "acceptee", "resolution": "Compte ouvert."},
    )
    assert r.json()["status"] == "acceptee"
    assert any(
        "acceptée" in n["title"] for n in client.get("/notifications", headers=analyste).json()
    )
    assert courriels(services, "reclamation_close")[0].destinataire == "analyste@banksynth.demo"
    assert any(x["id"] == ident for x in client.get("/reclamations", headers=aud).json())
    assert (
        client.patch(f"/reclamations/{ident}", headers=aud, json={"status": "rejetee"}).status_code
        == 403
    )
    assert client.delete(f"/reclamations/{ident}", headers=analyste).status_code == 403
    assert client.delete(f"/reclamations/{ident}", headers=sup).status_code == 204


def test_escalade_decision_et_journal(client, services):
    analyste = entete(client, "analyste@banksynth.demo")
    sup = entete(client, "superviseur@banksynth.demo")
    e = client.post(
        "/escalades", headers=analyste, json={"alertId": "T09", "reason": "Second avis svp"}
    ).json()
    assert courriels(services, "escalade")[0].destinataire == "superviseur@banksynth.demo"
    d = client.patch(
        f"/escalades/{e['id']}",
        headers=sup,
        json={"status": "bloque", "comment": "Blocage confirmé"},
    )
    assert d.json()["decidedBy"] == "Karim Haddad"
    assert courriels(services, "escalade_decision")[0].destinataire == "analyste@banksynth.demo"
    actions = [j["action"] for j in client.get("/journal", headers=sup).json()]
    assert "escalade blocage confirmé" in actions and "escalade demandée" in actions


def test_admin_cree_un_compte_avec_mot_de_passe_temporaire(client, services):
    admin = entete(client, "admin@banksynth.demo")
    corps = {
        "name": "Nina Petit",
        "email": "nina@banque.fr",
        "role": "analyst",
        "team": "Anti-fraude",
    }
    r = client.post("/admin/utilisateurs", headers=admin, json=corps)
    assert r.status_code == 201
    temporaire = r.json()["tempPassword"]  # renvoyé seulement sans SMTP (démo hors ligne)
    assert len(temporaire) == 12
    assert courriels(services, "invitation")[0].destinataire == "nina@banque.fr"
    connexion = client.post(
        "/auth/connexion", json={"email": "nina@banque.fr", "password": temporaire}
    )
    assert connexion.status_code == 200 and connexion.json()["user"]["mustChange"] is True
    h = {"Authorization": f"Bearer {connexion.json()['token']}"}
    change = client.post(
        "/auth/mot-de-passe", headers=h, json={"current": temporaire, "next": "Bienvenue#2026"}
    )
    assert change.status_code == 200
    assert client.get("/auth/moi", headers=h).json()["user"]["mustChange"] is False
    doublon = {"name": "Xavier", "email": "nina@banque.fr", "role": "analyst"}
    assert client.post("/admin/utilisateurs", headers=admin, json=doublon).status_code == 409
    assert client.delete("/admin/utilisateurs/U4", headers=admin).status_code == 409  # pas soi-même


def test_annonce_urgente_envoie_un_email_a_tous(client, services):
    admin = entete(client, "admin@banksynth.demo")
    r = client.post(
        "/annonces",
        headers=admin,
        json={"title": "Coupure réseau", "body": "API coupée 10 min", "level": "urgent"},
    )
    assert r.status_code == 201
    assert len(courriels(services, "annonce")) == 3
    analyste = entete(client, "analyste@banksynth.demo")
    assert client.get("/annonces", headers=analyste).json()[0]["title"] in (
        "Coupure réseau",
        "Maintenance de l'API vendredi 22 h",
    )


def test_changement_email_prevenu_aux_deux_adresses(client, services):
    admin = entete(client, "admin@banksynth.demo")
    r = client.patch(
        "/admin/utilisateurs/U3", headers=admin, json={"email": "lea.dubois@banque.fr"}
    )
    assert r.status_code == 200 and r.json()["email"] == "lea.dubois@banque.fr"
    dest = sorted(c.destinataire for c in courriels(services, "email_modifie"))
    assert dest == ["auditeur@banksynth.demo", "lea.dubois@banque.fr"]
    ok = client.post(
        "/auth/connexion", json={"email": "lea.dubois@banque.fr", "password": "Auditeur#2026"}
    )
    assert ok.status_code == 200
