"""Règles métier de secours, utilisées quand le détecteur LightGBM est indisponible.

Somme de points, sans modèle ni apprentissage : le service continue même si l'artefact est absent.
Les demandes au-dessus du seuil (environ 10 %, calé sur le mois 6) partent en revue manuelle.
"""

from __future__ import annotations

import operator
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

_OPERATEURS = {"==": operator.eq, ">=": operator.ge, "<=": operator.le}


@dataclass
class ResultatRegles:
    score: float
    seuil: float
    revue_manuelle: bool
    regles_declenchees: list[str]
    version: str


class ReglesSecours:
    def __init__(self, cfg: dict[str, Any]) -> None:
        self.version: str = cfg["version"]
        self.seuil: float = cfg["seuil"]
        self.regles: list[dict[str, Any]] = cfg["regles"]

    def evaluer(self, demande: dict[str, Any]) -> ResultatRegles:
        declenchees = [
            r for r in self.regles if _OPERATEURS[r["op"]](demande[r["variable"]], r["valeur"])
        ]
        score = round(sum(r["points"] for r in declenchees), 4)
        return ResultatRegles(
            score, self.seuil, score >= self.seuil, [r["nom"] for r in declenchees], self.version
        )

    def scores(self, df: pd.DataFrame) -> np.ndarray:
        """Version vectorisée, pour caler le seuil et mesurer les règles sur le mois 6."""
        total = np.zeros(len(df))
        for r in self.regles:
            total += r["points"] * _OPERATEURS[r["op"]](df[r["variable"]], r["valeur"]).to_numpy()
        return np.round(total, 4)
