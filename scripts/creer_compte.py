"""Crée ou met à jour un compte de la console depuis le terminal (par exemple un administrateur).

Le mot de passe est tapé au clavier, jamais affiché ni écrit dans un fichier : seule son empreinte
PBKDF2 est enregistrée. Base : BANKSYNTH_DATABASE_URL, sinon PostgreSQL de docker compose (.env),
sinon SQLite.

    python scripts/creer_compte.py
    python scripts/creer_compte.py --email prenom.nom@banque.fr --nom "Prénom Nom" --role admin
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE / "src"))

from sqlalchemy import select  # noqa: E402

from banksynth.espace.amorce import amorcer  # noqa: E402
from banksynth.espace.courriel import charger_env_local  # noqa: E402
from banksynth.espace.securite import POLITIQUE_DEFAUT, erreurs_mot_de_passe, hacher  # noqa: E402
from banksynth.espace.tables import ROLES, Utilisateur  # noqa: E402
from banksynth.ops.db import base_disponible, creer_moteur, creer_tables, fabrique_sessions  # noqa: E402

NOMS = {
    "analyst": "Analyste",
    "supervisor": "Superviseur",
    "auditor": "Auditeur",
    "admin": "Administrateur",
}


def url_base() -> str:
    charger_env_local(RACINE / ".env")
    if url := os.environ.get("BANKSYNTH_DATABASE_URL"):
        return url
    mdp = os.environ.get("POSTGRES_PASSWORD", "banksynth_dev")
    port = os.environ.get("PORT_POSTGRES", "5432")
    pg = f"postgresql+psycopg://banksynth:{mdp}@127.0.0.1:{port}/banksynth"
    if base_disponible(creer_moteur(pg)):
        return pg
    return f"sqlite:///{RACINE / 'banksynth.db'}"


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--email")
    p.add_argument("--nom")
    p.add_argument("--role", choices=ROLES)
    p.add_argument("--equipe", default="")
    a = p.parse_args()
    email = (a.email or input("Email : ")).strip().lower()
    nom = (a.nom or input("Nom complet : ")).strip()
    role = a.role or (
        input("Rôle (analyst, supervisor, auditor, admin) [admin] : ").strip() or "admin"
    )
    if role not in ROLES or "@" not in email or len(nom) < 2:
        raise SystemExit("Email, nom ou rôle invalide.")
    while True:
        mdp = getpass.getpass("Mot de passe (non affiché) : ")
        if erreurs := erreurs_mot_de_passe(mdp, POLITIQUE_DEFAUT):
            print("Refusé :", ", ".join(erreurs))
            continue
        if getpass.getpass("Confirmer : ") != mdp:
            print("Les deux saisies diffèrent.")
            continue
        break
    url = url_base()
    moteur = creer_moteur(url)
    creer_tables(moteur)
    with fabrique_sessions(moteur).begin() as s:
        amorcer(s)  # base neuve : les comptes de démonstration d'abord, comme au démarrage de l'API
        u = s.scalar(select(Utilisateur).where(Utilisateur.email == email))
        if u is None:
            u = Utilisateur(email=email, nom=nom, role=role, equipe=a.equipe, hash_mdp=hacher(mdp))
            s.add(u)
            action = "créé"
        else:
            u.nom, u.role, u.hash_mdp, u.statut, u.echecs, u.doit_changer = (
                nom,
                role,
                hacher(mdp),
                "active",
                0,
                False,
            )
            action = "mis à jour"
    base = url.split("@")[-1] if "@" in url else url
    print(f"Compte {action} : {email} ({NOMS[role]}) dans {base}. Connectez-vous sur la console.")


if __name__ == "__main__":
    main()
