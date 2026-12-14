"""POST /generate (asynchrone) et GET /generate/{dataset_id} (suivi)."""

from __future__ import annotations

import logging
import time
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from api.deps import ServicesDep, SessionDep
from api.schemas import ReponseGeneration, RequeteGeneration
from banksynth.ops.generation import Gates, Generateur, hacher_config
from banksynth.ops.services import Services
from banksynth.ops.tables import GenerationRun, SyntheticDataset

router = APIRouter(tags=["génération"])
journal = logging.getLogger("banksynth.api")


def _reponse(jeu: SyntheticDataset) -> ReponseGeneration:
    run = jeu.run
    return ReponseGeneration(
        run_id=run.id, dataset_id=jeu.id, generateur=run.generator, n=run.n_rows, seed=run.seed,
        config_hash=run.config_hash, verdict=jeu.gate_verdict, rapport=jeu.gate_report,
        duree_s=run.duration_s,
    )


def _generer(
    services: Services, generateur: Generateur, gates: Gates, dataset_id: int, r: RequeteGeneration
) -> None:
    """Tâche de fond : générer, contrôler, écrire le fichier puis le verdict."""
    debut = time.perf_counter()
    chemin: str | None = None
    n_lignes: int | None = None
    rapport: dict[str, Any]
    try:
        df = generateur.generer(r.generateur, r.n, r.seed, r.config)
        verdict, rapport = gates.evaluer(df)
        dossier = services.parametres.dossier_synthetique
        dossier.mkdir(parents=True, exist_ok=True)
        fichier = dossier / f"{r.generateur}_{dataset_id}.parquet"
        df.to_parquet(fichier, index=False)
        chemin, n_lignes = str(fichier), len(df)
    except Exception as erreur:
        journal.exception("Génération %s en échec", dataset_id)
        verdict, rapport = "erreur", {"erreur": f"{type(erreur).__name__} : {erreur}"}
    with services.sessions.begin() as session:
        jeu = session.get(SyntheticDataset, dataset_id)
        jeu.path, jeu.n_rows, jeu.gate_verdict, jeu.gate_report = chemin, n_lignes, verdict, rapport
        jeu.run.duration_s = round(time.perf_counter() - debut, 3)


@router.post("/generate", response_model=ReponseGeneration, status_code=202)
def generer(
    requete: RequeteGeneration, taches: BackgroundTasks, request: Request,
    services: ServicesDep, session: SessionDep,
) -> ReponseGeneration:
    run = GenerationRun(
        generator=requete.generateur, config_hash=hacher_config(requete.config),
        seed=requete.seed, n_rows=requete.n,
    )
    jeu = SyntheticDataset(run=run, gate_verdict="en_cours")
    session.add(jeu)
    session.commit()
    taches.add_task(
        _generer, services, request.app.state.generateur, request.app.state.gates, jeu.id, requete
    )
    return _reponse(jeu)


@router.get("/generate/{dataset_id}", response_model=ReponseGeneration)
def suivre(dataset_id: int, session: SessionDep) -> ReponseGeneration:
    jeu = session.get(SyntheticDataset, dataset_id)
    if jeu is None:
        raise HTTPException(404, f"Jeu {dataset_id} introuvable")
    return _reponse(jeu)
