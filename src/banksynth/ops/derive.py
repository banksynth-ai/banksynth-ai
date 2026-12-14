"""Dérive des données : PSI et KS par variable, par rapport à l'entraînement (mois 0-5).

La référence ne contient que des agrégats (bornes, proportions, fonction de répartition) :
aucune ligne du jeu BAF n'est copiée dans l'artefact.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from banksynth.models.schema_baf import CATEGORIES, NUMERIQUES

_EPS = 1e-4


def construire_reference(x: pd.DataFrame, n_classes: int = 10, n_grille: int = 200) -> dict:
    reference: dict[str, Any] = {}
    for v in NUMERIQUES:
        valeurs = np.sort(x[v].to_numpy(dtype=float))
        # Bornes internes des classes ; np.unique gère les variables discrètes ou binaires.
        bornes = np.unique(np.quantile(valeurs, np.linspace(0, 1, n_classes + 1)[1:-1]))
        grille = np.unique(np.quantile(valeurs, np.linspace(0, 1, n_grille)))
        repartition = np.searchsorted(valeurs, grille, side="right") / len(valeurs)
        reference[v] = {
            "bornes": bornes.tolist(),
            "proportions": _proportions(valeurs, bornes).tolist(),
            "grille": grille.tolist(),
            "repartition": repartition.tolist(),
        }
    for v, modalites in CATEGORIES.items():
        frequences = x[v].astype(str).value_counts(normalize=True)
        reference[v] = {"proportions": [float(frequences.get(m, 0.0)) for m in modalites]}
    return reference


def _proportions(valeurs: np.ndarray, bornes: np.ndarray) -> np.ndarray:
    # side="left" : classe i = ]borne[i-1], borne[i]] ; une valeur égale à la borne reste dedans
    indices = np.searchsorted(bornes, valeurs, side="left")
    return np.bincount(indices, minlength=len(bornes) + 1) / len(valeurs)


def psi(reference: np.ndarray, courant: np.ndarray) -> float:
    r, c = np.clip(reference, _EPS, None), np.clip(courant, _EPS, None)
    return float(np.sum((c - r) * np.log(c / r)))


def mesurer_derive(x: pd.DataFrame, reference: dict) -> dict[str, dict[str, float | None]]:
    """PSI pour toutes les variables, KS pour les variables numériques."""
    resultat: dict[str, dict[str, float | None]] = {}
    for v in NUMERIQUES:
        ref = reference[v]
        valeurs = np.sort(x[v].to_numpy(dtype=float))
        courant = _proportions(valeurs, np.asarray(ref["bornes"]))
        grille = np.asarray(ref["grille"])
        repartition = np.searchsorted(valeurs, grille, side="right") / len(valeurs)
        ks = float(np.max(np.abs(repartition - np.asarray(ref["repartition"]))))
        resultat[v] = {
            "psi": round(psi(np.asarray(ref["proportions"]), courant), 4),
            "ks": round(ks, 4),
        }
    for v, modalites in CATEGORIES.items():
        frequences = x[v].astype(str).value_counts(normalize=True)
        courant = np.array([float(frequences.get(m, 0.0)) for m in modalites])
        resultat[v] = {
            "psi": round(psi(np.asarray(reference[v]["proportions"]), courant), 4),
            "ks": None,
        }
    return resultat
