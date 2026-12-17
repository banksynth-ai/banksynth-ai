"""Dépendances de l'espace collaborateurs (M4) : session de base, utilisateur connecté, rôles."""

from __future__ import annotations

import threading
from collections.abc import Callable, Iterator
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from banksynth.espace.amorce import amorcer
from banksynth.espace.courriel import Messagerie
from banksynth.espace.securite import POLITIQUE_DEFAUT, empreinte
from banksynth.espace.tables import Jeton, JournalAction, Notification, Reglage, Utilisateur
from banksynth.ops.db import creer_tables


def maintenant() -> datetime:
    return datetime.now(timezone.utc)


def utc(d: datetime | None) -> datetime | None:
    """SQLite rend des dates sans fuseau : on les relit en UTC."""
    if d is not None and d.tzinfo is None:
        return d.replace(tzinfo=timezone.utc)
    return d


def iso(d: datetime | None) -> str | None:
    d = utc(d)
    return d.isoformat().replace("+00:00", "Z") if d else None


_VERROU = threading.Lock()


def _preparer(request: Request) -> None:
    """Crée les tables et les comptes une seule fois, même avec des requêtes simultanées."""
    etat = request.app.state
    if getattr(etat, "espace_pret", False):
        return
    with _VERROU:
        if getattr(etat, "espace_pret", False):
            return
        _initialiser(etat)


def _initialiser(etat) -> None:
    services = etat.services
    creer_tables(services.moteur)  # idempotent : ajoute seulement les tables manquantes
    with services.sessions.begin() as s:
        amorcer(s)
    if not hasattr(etat, "messagerie"):
        etat.messagerie = Messagerie(services.sessions)
    etat.espace_pret = True


def obtenir_session(request: Request) -> Iterator[Session]:
    try:
        _preparer(request)
        with request.app.state.services.sessions.begin() as session:
            yield session
    except OperationalError as erreur:
        raise HTTPException(503, "Base de données indisponible") from erreur


SessionEspace = Annotated[Session, Depends(obtenir_session)]


def messagerie(request: Request) -> Messagerie:
    return request.app.state.messagerie


MessagerieDep = Annotated[Messagerie, Depends(messagerie)]


def politique(s: Session) -> dict[str, Any]:
    r = s.get(Reglage, "politique")
    return {**POLITIQUE_DEFAUT, **(r.valeur if r else {})}


def utilisateur_courant(
    s: SessionEspace, authorization: Annotated[str | None, Header()] = None
) -> Utilisateur:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, {"raison": "non_connecte"})
    jeton = s.scalar(
        select(Jeton).where(
            Jeton.empreinte == empreinte(authorization[7:].strip()), Jeton.type == "session"
        )
    )
    t = maintenant()
    if jeton is None or jeton.utilise_le is not None or utc(jeton.expire_le) < t:
        raise HTTPException(401, {"raison": "session_invalide"})
    inactif = timedelta(minutes=int(politique(s)["idleMinutes"]))
    if t - utc(jeton.derniere_activite) > inactif:
        jeton.utilise_le = t
        raise HTTPException(401, {"raison": "session_expiree"})
    u = s.get(Utilisateur, jeton.utilisateur_id)
    if u is None or u.statut != "active":
        raise HTTPException(401, {"raison": "compte_inactif"})
    if t - utc(jeton.derniere_activite) > timedelta(seconds=20):
        jeton.derniere_activite = t
    return u


Moi = Annotated[Utilisateur, Depends(utilisateur_courant)]


def exiger(*roles: str) -> Callable[[Utilisateur], Utilisateur]:
    def verifier(u: Moi) -> Utilisateur:
        if u.role not in roles:
            raise HTTPException(403, {"raison": "role_insuffisant", "roles": list(roles)})
        return u

    return verifier


def ident_utilisateur(u: Utilisateur) -> str:
    return f"U{u.id}"


def num_utilisateur(ident: str) -> int:
    try:
        return int(ident.lstrip("Uu"))
    except ValueError as e:
        raise HTTPException(404, "Utilisateur introuvable") from e


def journaliser(
    s: Session, acteur: Utilisateur | str, action: str, cible: str, statut: str = "ok"
) -> None:
    if isinstance(acteur, Utilisateur):
        s.add(
            JournalAction(
                acteur=acteur.nom, acteur_id=acteur.id, action=action, cible=cible, statut=statut
            )
        )
    else:
        s.add(JournalAction(acteur=acteur, action=action, cible=cible, statut=statut))


def notifier(
    s: Session,
    destinataires: list[Utilisateur],
    titre: str,
    corps: str = "",
    lien: str | None = None,
    ton: str = "brand",
) -> None:
    for u in destinataires:
        s.add(Notification(utilisateur_id=u.id, titre=titre[:200], corps=corps, lien=lien, ton=ton))


def par_roles(s: Session, *roles: str) -> list[Utilisateur]:
    return list(
        s.scalars(
            select(Utilisateur).where(Utilisateur.role.in_(roles), Utilisateur.statut == "active")
        )
    )


def par_nom(s: Session, nom: str | None) -> Utilisateur | None:
    if not nom:
        return None
    return s.scalar(select(Utilisateur).where(Utilisateur.nom == nom))
