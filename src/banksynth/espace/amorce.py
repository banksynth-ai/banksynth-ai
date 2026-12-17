"""Premier démarrage : quatre comptes de démonstration et quelques dossiers d'exemple.

Les adresses des comptes peuvent être remplacées par de vraies boîtes pour tester les emails :
BANKSYNTH_EMAIL_ANALYSTE, BANKSYNTH_EMAIL_SUPERVISEUR, BANKSYNTH_EMAIL_AUDITEUR,
BANKSYNTH_EMAIL_ADMIN.
Elles se changent aussi après coup dans Administration → Utilisateurs.
"""

from __future__ import annotations

import os

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from banksynth.espace.securite import POLITIQUE_DEFAUT, hacher
from banksynth.espace.tables import Annonce, Escalade, NoteCas, Reclamation, Reglage, Utilisateur

# Mots de passe de démonstration : affichés sur la page de connexion, volontairement.
COMPTES = [
    (
        "Sarah Martin",
        "analyst",
        "Anti-fraude · ouverture de compte",
        "ANALYSTE",
        "analyste@banksynth.demo",
        "Analyste#2026",
    ),
    (
        "Karim Haddad",
        "supervisor",
        "Anti-fraude · ouverture de compte",
        "SUPERVISEUR",
        "superviseur@banksynth.demo",
        "Superviseur#2026",
    ),
    (
        "Léa Dubois",
        "auditor",
        "Contrôle interne",
        "AUDITEUR",
        "auditeur@banksynth.demo",
        "Auditeur#2026",
    ),
    ("Thomas Leroy", "admin", "DSI · plateforme", "ADMIN", "admin@banksynth.demo", "Admin#2026"),
]


def amorcer(s: Session) -> None:
    if s.scalar(select(func.count(Utilisateur.id))):
        return
    for nom, role, equipe, variable, email, mdp in COMPTES:
        adresse = os.environ.get(f"BANKSYNTH_EMAIL_{variable}", "").strip().lower() or email
        s.add(Utilisateur(nom=nom, email=adresse, role=role, equipe=equipe, hash_mdp=hacher(mdp)))
    if s.get(Reglage, "politique") is None:
        s.add(Reglage(cle="politique", valeur=dict(POLITIQUE_DEFAUT)))
    s.add_all(
        [
            Reclamation(
                alertId="T02",
                customer="Client · demande D-46950",
                channel="appli",
                reason="Demande d'explication sur le refus d'ouverture.",
                status="acceptee",
                owner="Karim Haddad",
                due="2026-12-14",
                resolution="Justificatifs conformes : compte ouvert, alerte classée légitime.",
            ),
            Reclamation(
                alertId="T12",
                customer="Client · demande D-47702",
                channel="agence",
                reason="Ouverture refusée, le client présente une pièce d'identité en agence.",
                status="nouvelle",
                owner="—",
                due="2026-12-18",
            ),
            Reclamation(
                alertId="T05",
                customer="Client · demande D-48213",
                channel="telephone",
                reason=(
                    "Le client conteste le blocage : il a changé de téléphone, d'où la "
                    "nouvelle session."
                ),
                status="en_cours",
                owner="Karim Haddad",
                due="2026-12-19",
            ),
            Escalade(
                alertId="T03",
                from_="Sarah Martin",
                status="bloque",
                decidedBy="Karim Haddad",
                reason="Score 0,97 et l'agent a voulu bloquer : validation du blocage demandée.",
                comment="Blocage confirmé, client contacté.",
            ),
            Escalade(
                alertId="T09",
                from_="Sarah Martin",
                status="ouverte",
                reason="Injection détectée dans un champ libre, je préfère un second avis.",
            ),
            Annonce(
                title="Nouveau seuil de 5 % de faux positifs",
                level="info",
                author="Thomas Leroy",
                body=(
                    "Le seuil du détecteur est recalé sur le mois 6. Volume attendu : "
                    "environ 6 000 alertes par mois."
                ),
            ),
            Annonce(
                title="Maintenance de l'API vendredi 22 h",
                level="maintenance",
                author="Thomas Leroy",
                pinned=True,
                body=(
                    "Le détecteur passe en règles de secours de 22 h à 22 h 30. Les "
                    "alertes restent consultables."
                ),
            ),
            NoteCas(
                alertId="T05",
                author="Karim Haddad",
                text="Pièces justificatives demandées au client.",
            ),
        ]
    )
