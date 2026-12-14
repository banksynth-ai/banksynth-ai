"""Outils communs aux tests M3. Données FACTICES : aucun chiffre de ces tests n'est un résultat."""

from __future__ import annotations

import copy
import os
from pathlib import Path

from banksynth.config import load_config
from banksynth.data.fake import make_fake_baf
from banksynth.models.detecteur import Detecteur, entrainer
from banksynth.models.schema_baf import CATEGORIES, VARIABLES, preparer
from banksynth.ops.config import Parametres
from banksynth.ops.db import creer_moteur
from banksynth.ops.derive import construire_reference
from banksynth.ops.tables import Base


def config_test() -> dict:
    cfg = copy.deepcopy(load_config("configs/m3.yaml"))
    cfg["detecteur"]["lightgbm"] |= {"n_estimators": 30, "min_child_samples": 20}
    cfg["api"]["intervalle_sante_s"] = 0  # pas de fil d'exécution pendant les tests
    cfg["seuils"]["min_observations"] = 50
    return cfg


def petit_detecteur(cfg: dict, seuil: float | None = None) -> Detecteur:
    df = make_fake_baf(n_rows=4000, fraud_rate=0.05, seed=1)
    x, y = preparer(df), df["fraud_bool"].to_numpy()
    modele = entrainer(x, y, "E1", 0, cfg["detecteur"])
    meta = {"version": "test-factice", "seuil": 0.5 if seuil is None else seuil}
    return Detecteur(modele, meta, construire_reference(x))


def parametres_test(dossier: Path, cfg: dict) -> Parametres:
    """SQLite en mémoire par défaut ; PostgreSQL si BANKSYNTH_TEST_DATABASE_URL est défini (CI)."""
    url = os.environ.get("BANKSYNTH_TEST_DATABASE_URL", "sqlite://")
    if not url.startswith("sqlite"):
        # Garde-fou : les tests vident la base, jamais celle de la démo.
        assert "test" in url.rsplit("/", 1)[-1], "la base de test doit contenir « test »"
        moteur = creer_moteur(url)
        Base.metadata.drop_all(moteur)
        moteur.dispose()
    return Parametres(cfg=cfg, base_url=url, dossier_artefact=dossier / "detecteur",
                      dossier_synthetique=dossier / "synthetic", simulation_autorisee=True)


def demande_json(i: int = 0) -> dict:
    """Une demande valide pour l'API, tirée du jeu factice."""
    ligne = make_fake_baf(n_rows=i + 1, seed=3).iloc[i]
    entiers = {v for v in VARIABLES if v not in CATEGORIES and float(ligne[v]).is_integer()}
    return {
        v: str(ligne[v]) if v in CATEGORIES else int(ligne[v]) if v in entiers
        else int(ligne[v]) if v == "credit_risk_score" else float(ligne[v])
        for v in VARIABLES
    }
