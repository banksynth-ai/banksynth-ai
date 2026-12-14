"""Interface entre POST /generate (M3), les générateurs (M2) et les quality gates (M1).

Générateurs et gates ne sont pas codés ici. Pour brancher les vrais, donner leur chemin :
    BANKSYNTH_GENERATEUR="module:objet"   objet.generer(nom, n, graine, config) -> DataFrame
    BANKSYNTH_GATES="module:objet"        objet.evaluer(df) -> (verdict, rapport)
"""

from __future__ import annotations

import hashlib
import importlib
import json
import os
from typing import Any, Protocol

import pandas as pd

from banksynth.data.fake import make_fake_baf


class Generateur(Protocol):
    def generer(self, nom: str, n: int, graine: int, config: dict[str, Any]) -> pd.DataFrame: ...


class Gates(Protocol):
    def evaluer(self, df: pd.DataFrame) -> tuple[str, dict[str, Any]]: ...


class GenerateurStub:
    """BOUCHON — lignes aléatoires au format BAF, sans rapport avec un vrai générateur."""

    def generer(self, nom: str, n: int, graine: int, config: dict[str, Any]) -> pd.DataFrame:
        return make_fake_baf(n_rows=n, fraud_rate=1.1, seed=graine)  # taux > 1 : que des fraudes


class GatesStub:
    """BOUCHON — ne juge rien : le verdict est « non_evalue », jamais « accepte »."""

    def evaluer(self, df: pd.DataFrame) -> tuple[str, dict[str, Any]]:
        return "non_evalue", {"statut": "factice", "raison": "quality gates de M1 non branchées"}


def hacher_config(config: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()[:16]


def _importer(variable: str, defaut: Any) -> Any:
    chemin = os.environ.get(variable)
    if not chemin:
        return defaut
    module, _, objet = chemin.partition(":")
    cible = getattr(importlib.import_module(module), objet)
    return cible() if isinstance(cible, type) else cible


def charger_generateur() -> Generateur:
    return _importer("BANKSYNTH_GENERATEUR", GenerateurStub())


def charger_gates() -> Gates:
    return _importer("BANKSYNTH_GATES", GatesStub())
