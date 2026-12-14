"""Dépendances partagées par les routes."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from banksynth.ops.services import Services


def obtenir_services(request: Request) -> Services:
    return request.app.state.services


ServicesDep = Annotated[Services, Depends(obtenir_services)]


def obtenir_session(services: ServicesDep) -> Iterator[Session]:
    """Session de lecture et d'écriture ; 503 explicite si la base ne répond pas."""
    try:
        with services.sessions() as session:
            yield session
    except OperationalError as erreur:
        services.base_ok = False
        raise HTTPException(503, "Base de données indisponible") from erreur


SessionDep = Annotated[Session, Depends(obtenir_session)]
