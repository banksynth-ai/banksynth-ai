"""Adaptateur entre POST /generate (M3) et les quality gates de M1 (`synthetic/gates.py`).

M1 compare un jeu synthétique à deux moitiés disjointes des vraies fraudes des mois 0 à 5. Le code
de M1 est appelé tel quel. Sans Base.csv, le verdict est « non_evalue » : jamais « accepte ».
"""

from __future__ import annotations

import math
import os
import threading
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from banksynth.config import resolve
from banksynth.models.schema_baf import CIBLE, MOIS, VARIABLES, preparer

MOIS_TRAIN = range(6)  # jamais les mois 6 et 7 : ils servent à la validation et au test
LIGNES_MIN = 100  # en dessous, les distributions et l'AUC ne veulent rien dire


def charger_fraudes_train(chemin: Path) -> pd.DataFrame:
    """Lit Base.csv par morceaux et ne garde que les fraudes des mois 0 à 5."""
    morceaux = pd.read_csv(chemin, usecols=[*VARIABLES, CIBLE, MOIS], chunksize=200_000)
    fraudes = [m[(m[CIBLE] == 1) & m[MOIS].isin(MOIS_TRAIN)] for m in morceaux]
    return preparer(pd.concat(fraudes, ignore_index=True))


def _nombre(valeur: float) -> float | None:
    """JSON ne connaît pas NaN : une valeur non calculable devient null."""
    return round(float(valeur), 6) if math.isfinite(valeur) else None


class GatesM1:
    def __init__(self, donnees: Path | str | None = None, graine: int = 0) -> None:
        self.donnees = resolve(
            donnees or os.environ.get("BANKSYNTH_DONNEES", "data/raw/Base.csv")
        )
        self.graine = graine
        self._moities: tuple[pd.DataFrame, pd.DataFrame] | None = None
        self._verrou = threading.Lock()  # deux générations simultanées : une seule lecture

    def _reference(self) -> tuple[pd.DataFrame, pd.DataFrame]:
        with self._verrou:
            if self._moities is None:
                fraudes = charger_fraudes_train(self.donnees)
                ordre = np.random.default_rng(self.graine).permutation(len(fraudes))
                milieu = len(fraudes) // 2
                self._moities = (
                    fraudes.iloc[ordre[:milieu]].reset_index(drop=True),
                    fraudes.iloc[ordre[milieu:]].reset_index(drop=True),
                )
            return self._moities

    def evaluer(self, df: pd.DataFrame) -> tuple[str, dict[str, Any]]:
        if not self.donnees.is_file():
            return "non_evalue", {"raison": f"données réelles absentes : {self.donnees.name}"}
        if len(df) < LIGNES_MIN:
            return "non_evalue", {"raison": f"moins de {LIGNES_MIN} lignes : mesure non fiable"}
        # Import tardif : scikit-learn et scipy ne sont chargés que si on évalue vraiment.
        from banksynth.synthetic.gates import evaluate

        reelle_a, reelle_b = self._reference()
        rapport = evaluate(df, reelle_a, reelle_b, seed=self.graine)
        return "accepte" if rapport.accepted else "rejete", {
            "statut": "mesuré",
            "reference": f"{len(reelle_a)} + {len(reelle_b)} fraudes réelles, mois 0 à 5",
            "gates": [
                {"nom": g.name, "valeur": _nombre(g.value), "seuil": g.threshold,
                 "passe": bool(g.passed), "detail": g.detail}
                for g in rapport.gates
            ],
        }
