"""POST /explain : explication d'une alerte par la cascade de M4."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from api.deps import ServicesDep, SessionDep
from api.schemas import AppelLLMSortie, ReponseExplication, RequeteExplication
from banksynth.ops.tables import Alert

router = APIRouter(tags=["explication"])


@router.post("/explain", response_model=ReponseExplication)
def expliquer(
    requete: RequeteExplication, services: ServicesDep, session: SessionDep
) -> ReponseExplication:
    alerte = session.get(Alert, requete.alert_id)
    if alerte is None:
        raise HTTPException(404, f"Alerte {requete.alert_id} introuvable")
    session.close()  # ne pas garder une connexion pendant l'appel au LLM (plusieurs secondes)
    e = services.expliquer(alerte, requete.question)
    return ReponseExplication(
        explanation_id=e.explanation_id, alert_id=e.alert_id, route=e.route, statut=e.statut,
        explication=e.explication, facteurs_cites=e.facteurs, motif=e.motif,
        shap_top5=e.shap_top5, simule=e.simule,
        appels=[
            AppelLLMSortie(
                role=a.role, modele=a.modele, tokens_in=a.tokens_in, tokens_out=a.tokens_out,
                latence_ms=a.latence_ms, motifs=a.motifs,
            )
            for a in e.appels
        ],
    )
