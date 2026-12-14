"""Lecture des alertes et notes de revue : nécessaires à l'interface de M4."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import select

from api.deps import SessionDep
from api.schemas import AlerteSortie, NoteSortie, RequeteNote
from banksynth.ops.tables import Alert, ReviewNote

router = APIRouter(prefix="/alerts", tags=["alertes"])


def _alerte(session: SessionDep, alerte_id: int) -> Alert:
    alerte = session.get(Alert, alerte_id)
    if alerte is None:
        raise HTTPException(404, f"Alerte {alerte_id} introuvable")
    return alerte


@router.get("", response_model=list[AlerteSortie])
def lister(
    session: SessionDep,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
    decalage: Annotated[int, Query(ge=0)] = 0,
) -> list[Alert]:
    requete = select(Alert).order_by(Alert.id.desc()).limit(limite).offset(decalage)
    return list(session.scalars(requete))


@router.get("/{alerte_id}", response_model=AlerteSortie)
def lire(alerte_id: int, session: SessionDep) -> Alert:
    return _alerte(session, alerte_id)


@router.get("/{alerte_id}/notes", response_model=list[NoteSortie])
def lister_notes(alerte_id: int, session: SessionDep) -> list[ReviewNote]:
    _alerte(session, alerte_id)
    requete = select(ReviewNote).where(ReviewNote.alert_id == alerte_id).order_by(ReviewNote.id)
    return list(session.scalars(requete))


@router.post("/{alerte_id}/notes", response_model=NoteSortie, status_code=201)
def ajouter_note(alerte_id: int, note: RequeteNote, session: SessionDep) -> ReviewNote:
    _alerte(session, alerte_id)
    ligne = ReviewNote(alert_id=alerte_id, **note.model_dump())
    session.add(ligne)
    session.commit()
    return ligne
