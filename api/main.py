"""Point d'entrée de l'API : uvicorn api.main:app"""

from __future__ import annotations

import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request

from api.routers import alertes, comptes, espace, explain, exploitation, generate, score
from banksynth.ops.config import Parametres
from banksynth.ops.generation import charger_gates, charger_generateur
from banksynth.ops.services import Services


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
        try:
            reponse = await suivant(request)
            statut = reponse.status_code
            return reponse
        finally:
            # Le modèle de route (/alerts/{id}) évite une série par identifiant.
            route = request.scope.get("route")
            if route is not None and statut != 422:
                app.state.services.mesures.latence(
                    f"{request.method} {getattr(route, 'path', '?')}",
                    (time.perf_counter() - debut) * 1000,
                    statut >= 500,
                )

    # comptes et espace : espace collaborateurs de M4 (connexion, emails, réclamations...)
    for module in (score, explain, generate, alertes, exploitation, comptes, espace):
        app.include_router(module.router)
    return app


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
app = creer_app()
