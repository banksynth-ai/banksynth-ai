"""Point d'entrée de l'API : uvicorn api.main:app"""

from __future__ import annotations

import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request

from api.routers import agent, alertes, comptes, espace, explain, exploitation, generate, score
from banksynth.ops.config import Parametres
from banksynth.ops.generation import charger_gates, charger_generateur
from banksynth.ops.journalisation import configurer, nouvel_id, requete_id
from banksynth.ops.services import Services

journal = logging.getLogger("banksynth.acces")


def creer_app(services: Services | None = None) -> FastAPI:
    """Fabrique : les tests passent leurs propres services (SQLite, bouchon, petit modèle)."""

    @asynccontextmanager
    async def cycle_de_vie(app: FastAPI) -> AsyncIterator[None]:
        app.state.services = services or Services(Parametres.depuis_environnement())
        app.state.generateur, app.state.gates = charger_generateur(), charger_gates()
        app.state.services.demarrer()
        yield
        app.state.services.arreter()

    app = FastAPI(title="BankSynth AI — API", version="0.1.0", lifespan=cycle_de_vie)

    @app.middleware("http")
    async def mesurer_latence(request: Request, suivant):
        debut, statut = time.perf_counter(), 500
        identifiant = nouvel_id(request.headers.get("x-request-id"))
        jeton = requete_id.set(identifiant)
        try:
            reponse = await suivant(request)
            statut = reponse.status_code
            reponse.headers["X-Request-ID"] = identifiant
            return reponse
        finally:
            # Le modèle de route (/alerts/{id}) évite une série par identifiant.
            route = request.scope.get("route")
            chemin = getattr(route, "path", None)
            duree_ms = (time.perf_counter() - debut) * 1000
            if route is not None and statut != 422:
                app.state.services.mesures.latence(
                    f"{request.method} {chemin or '?'}", duree_ms, statut >= 500
                )
            # Modèle de route et non l'adresse réelle : elle peut contenir un jeton (M4).
            journal.info("requête", extra={"champs": {
                "methode": request.method, "route": chemin, "statut": statut,
                "duree_ms": round(duree_ms, 1)}})
            requete_id.reset(jeton)

    # comptes et espace : espace collaborateurs de M4 (connexion, emails, réclamations...)
    for module in (score, explain, generate, alertes, exploitation, comptes, espace, agent):
        app.include_router(module.router)
    return app


configurer()
app = creer_app()
