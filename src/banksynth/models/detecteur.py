"""Détecteur de fraude LightGBM : entraînement E1 / E2, sauvegarde, score et top-5 SHAP.

E1 : pondération des classes (scale_pos_weight).
E2 : SMOTE-NC (imbalanced-learn) sur l'entraînement seulement, sans pondération.

Les valeurs SHAP viennent de LightGBM lui-même (pred_contrib=True) : c'est l'algorithme TreeSHAP
exact, en log-odds. Somme des contributions + valeur de base = score brut du modèle.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

from banksynth.models.schema_baf import CATEGORIES, NUMERIQUES, VARIABLES, preparer

EXPERIENCES = ("E1", "E2")


def _appliquer_smote(
    x: pd.DataFrame, y: np.ndarray, ratio: float, k_voisins: int, graine: int
) -> tuple[pd.DataFrame, np.ndarray]:
    """SMOTE-NC : interpole les numériques, vote majoritaire des voisins pour les catégories."""
    from imblearn.over_sampling import SMOTENC  # absent de l'image de l'API

    if y.sum() / max((y == 0).sum(), 1) >= ratio:
        return x, y  # déjà au-dessus du ratio demandé
    codes = x.copy()
    for v in CATEGORIES:
        codes[v] = codes[v].cat.codes
    smote = SMOTENC(
        categorical_features=[VARIABLES.index(v) for v in CATEGORIES],
        sampling_strategy=ratio, k_neighbors=k_voisins, random_state=graine,
    )
    x_res, y_res = smote.fit_resample(codes.to_numpy(dtype=float), y)
    sortie = pd.DataFrame(x_res, columns=VARIABLES)
    for v, modalites in CATEGORIES.items():
        sortie[v] = pd.Categorical.from_codes(sortie[v].astype(int), categories=modalites)
    for v in NUMERIQUES:  # une variable entière le reste après interpolation
        colonne = x[v].to_numpy()
        if np.all(colonne == np.round(colonne)):
            sortie[v] = sortie[v].round()
    return sortie, y_res


def entrainer(
    x: pd.DataFrame, y: np.ndarray, experience: str, graine: int, cfg: dict[str, Any]
) -> lgb.Booster:
    """Entraîne sur la partition d'entraînement uniquement. `x` doit sortir de `preparer()`."""
    if experience not in EXPERIENCES:
        raise ValueError(f"Expérience inconnue : {experience} (choix : {EXPERIENCES})")
    params = dict(cfg["lightgbm"])
    n_arbres = params.pop("n_estimators")
    params |= {"objective": "binary", "seed": graine, "deterministic": True,
               "force_row_wise": True, "verbosity": -1}
    if experience == "E1":
        params["scale_pos_weight"] = float((y == 0).sum() / (y == 1).sum())
    else:
        s = cfg["smote"]
        x, y = _appliquer_smote(x, y, s["ratio"], s["k_voisins"], graine)
    donnees = lgb.Dataset(x, label=y, categorical_feature=list(CATEGORIES), free_raw_data=True)
    return lgb.train(params, donnees, num_boost_round=n_arbres)


def top5_shap(contributions: np.ndarray, ligne: pd.Series) -> list[dict[str, Any]]:
    """Les cinq plus fortes contributions en valeur absolue, au format attendu par la cascade."""
    ordre = np.argsort(-np.abs(contributions))[:5]
    return [
        {
            "feature": VARIABLES[i],
            "value": ligne[VARIABLES[i]] if VARIABLES[i] in CATEGORIES
            else round(float(ligne[VARIABLES[i]]), 4),
            "shap": round(float(contributions[i]), 4),
            "effect": "augmente" if contributions[i] > 0 else "diminue",
        }
        for i in ordre
    ]


@dataclass
class Prediction:
    score: float
    alerte: bool
    top5: list[dict[str, Any]]


class Detecteur:
    """Modèle + seuil + métadonnées + référence de dérive, chargés depuis un dossier."""

    def __init__(self, modele: lgb.Booster, meta: dict[str, Any], reference: dict) -> None:
        if modele.feature_name() != VARIABLES:
            raise ValueError("L'artefact n'a pas les mêmes variables que le schéma BAF")
        self.modele, self.meta, self.reference = modele, meta, reference
        self.seuil: float = meta["seuil"]
        self.version: str = meta["version"]

    @classmethod
    def charger(cls, dossier: Path) -> Detecteur:
        modele = lgb.Booster(model_file=str(dossier / "modele.txt"))
        meta = json.loads((dossier / "meta.json").read_text(encoding="utf-8"))
        reference = json.loads((dossier / "reference.json").read_text(encoding="utf-8"))
        return cls(modele, meta, reference)

    def sauvegarder(self, dossier: Path) -> None:
        dossier.mkdir(parents=True, exist_ok=True)
        self.modele.save_model(str(dossier / "modele.txt"))
        (dossier / "meta.json").write_text(
            json.dumps(self.meta, ensure_ascii=False, indent=2), encoding="utf-8")
        (dossier / "reference.json").write_text(json.dumps(self.reference), encoding="utf-8")

    def predire(self, demande: dict[str, Any]) -> Prediction:
        """Une demande : un seul passage dans les arbres donne le SHAP, puis le score."""
        x = preparer(pd.DataFrame([demande]))
        contributions = np.asarray(self.modele.predict(x, pred_contrib=True, num_threads=1))[0]
        score = float(1 / (1 + np.exp(-contributions.sum())))
        return Prediction(score, score > self.seuil, top5_shap(contributions[:-1], x.iloc[0]))
