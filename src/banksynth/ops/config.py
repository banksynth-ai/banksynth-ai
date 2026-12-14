"""Configuration M3 : configs/m3.yaml, surchargée par les variables d'environnement."""

from __future__ import annotations

import copy
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from banksynth.config import load_config, resolve

BASE_PAR_DEFAUT = "sqlite:///banksynth.db"


def _vrai(valeur: str | None) -> bool:
    return (valeur or "").strip().lower() in {"1", "true", "oui", "yes"}


@dataclass
class Parametres:
    """Réglages de l'API. Construits par `depuis_environnement()` ou à la main dans les tests."""

    cfg: dict[str, Any]
    base_url: str = BASE_PAR_DEFAUT
    dossier_artefact: Path = field(default_factory=lambda: resolve("artifacts/detecteur"))
    dossier_synthetique: Path = field(default_factory=lambda: resolve("data/synthetic"))
    simulation_autorisee: bool = False

    @classmethod
    def depuis_environnement(cls) -> Parametres:
        env = os.environ
        cfg = copy.deepcopy(load_config("configs/m3.yaml"))
        expl = cfg["explication"]
        expl["mode"] = env.get("BANKSYNTH_CASCADE", expl["mode"])
        expl["ollama_url"] = env.get("BANKSYNTH_OLLAMA_URL", expl["ollama_url"])
        return cls(
            cfg=cfg,
            base_url=env.get("BANKSYNTH_DATABASE_URL", BASE_PAR_DEFAUT),
            dossier_artefact=resolve(
                env.get("BANKSYNTH_ARTEFACT", cfg["detecteur"]["dossier_artefact"])
            ),
            dossier_synthetique=resolve(env.get("BANKSYNTH_SYNTHETIQUE", "data/synthetic")),
            simulation_autorisee=_vrai(env.get("BANKSYNTH_SIMULATION")),
        )
