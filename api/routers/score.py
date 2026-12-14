"""POST /score : détection d'une demande."""

from __future__ import annotations

from fastapi import APIRouter

from api.deps import ServicesDep
from api.schemas import ReponseScore, RequeteScore

router = APIRouter(tags=["détection"])


@router.post("/score", response_model=ReponseScore)
def scorer(requete: RequeteScore, services: ServicesDep) -> ReponseScore:
    r = services.scorer(requete.demande.model_dump(), requete.application_id, requete.month)
    return ReponseScore(
        application_id=requete.application_id, alert_id=r.alert_id, score=r.score, seuil=r.seuil,
        alerte=r.alerte, shap_top5=r.shap_top5, version=r.version, mode=r.mode,
        revue_manuelle=r.revue_manuelle, regles_declenchees=r.regles, enregistre=r.enregistre,
    )
