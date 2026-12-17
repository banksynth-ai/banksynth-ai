"""Logs structurés : une ligne JSON par événement, reliée à sa requête par `requete_id`.

L'identifiant vient de l'en-tête X-Request-ID ou est créé par l'API, puis renvoyé au client. Les
données de la demande ne sont jamais écrites dans les logs (minimisation).
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from contextvars import ContextVar
from datetime import datetime, timezone

UTC = timezone.utc  # datetime.UTC n'existe qu'à partir de Python 3.11 (le projet accepte 3.10)


requete_id: ContextVar[str | None] = ContextVar("requete_id", default=None)
_FORMAT_ID = re.compile(r"[\w.-]{1,64}")


def nouvel_id(propose: str | None) -> str:
    """Garde l'identifiant du client s'il est propre, sinon en crée un."""
    return propose if propose and _FORMAT_ID.fullmatch(propose) else uuid.uuid4().hex[:16]


class FormatJSON(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        ligne = {
            "date": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "niveau": record.levelname,
            "source": record.name,
            "requete_id": requete_id.get(),
            "message": record.getMessage(),
        } | getattr(record, "champs", {})
        if record.exc_info:
            ligne["exception"] = self.formatException(record.exc_info)
        return json.dumps(ligne, ensure_ascii=False, default=str)


def configurer() -> None:
    sortie = logging.StreamHandler()
    sortie.setFormatter(FormatJSON())
    logging.basicConfig(level=logging.INFO, handlers=[sortie], force=True)
