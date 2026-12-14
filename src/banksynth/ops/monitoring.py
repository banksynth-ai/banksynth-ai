"""Mesures d'exploitation et comparaison aux seuils du dossier (section 14).

Latences, taux d'alertes et dérive : en mémoire, sur les dernières requêtes (un seul processus).
Indicateurs LLM : lus dans la base (llm_calls, explanations), donc conservés au redémarrage.
"""

from __future__ import annotations

import threading
from collections import Counter, deque
from typing import Any

import numpy as np
import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from banksynth.models.schema_baf import preparer
from banksynth.ops.derive import mesurer_derive
from banksynth.ops.tables import Explanation, LlmCall


class Mesures:
    def __init__(self, taille: int = 2000) -> None:
        self._verrou = threading.Lock()
        self._taille = taille
        self._latences: dict[str, deque[float]] = {}
        self._erreurs: Counter[str] = Counter()
        self._demandes: deque[dict[str, Any]] = deque(maxlen=taille)
        self._alertes: deque[bool] = deque(maxlen=taille)
        self.scores_degrades = 0
        self.explications_degradees = 0
        self.ecritures_perdues = 0
        self._version = 0
        self._cache_derive: tuple[int, dict] | None = None

    def latence(self, route: str, duree_ms: float, erreur: bool) -> None:
        with self._verrou:
            self._latences.setdefault(route, deque(maxlen=self._taille)).append(duree_ms)
            if erreur:
                self._erreurs[route] += 1

    def score(self, demande: dict[str, Any], alerte: bool, degrade: bool) -> None:
        with self._verrou:
            self._demandes.append(demande)
            self._version += 1
            if degrade:
                self.scores_degrades += 1
            else:
                self._alertes.append(alerte)  # le taux surveille le modèle, pas les règles

    def compter(self, nom: str) -> None:
        with self._verrou:
            setattr(self, nom, getattr(self, nom) + 1)

    def latences(self) -> dict[str, dict[str, float]]:
        with self._verrou:
            copie = {r: (list(v), self._erreurs[r]) for r, v in self._latences.items()}
        return {
            r: {
                "n": len(v),
                "p50_ms": round(float(np.percentile(v, 50)), 1),
                "p95_ms": round(float(np.percentile(v, 95)), 1),
                "erreurs_5xx": erreurs,
            }
            for r, (v, erreurs) in copie.items()
        }

    def taux_alertes(self) -> tuple[int, float | None]:
        with self._verrou:
            n = len(self._alertes)
            return n, (sum(self._alertes) / n if n else None)

    def derive(self, reference: dict | None, min_observations: int) -> dict[str, Any]:
        with self._verrou:
            n, version = len(self._demandes), self._version
            if reference is None or n < min_observations:
                return {"n": n, "statut": "pas assez de données", "variables": {}}
            if self._cache_derive and self._cache_derive[0] == version:
                return self._cache_derive[1]
            demandes = list(self._demandes)
        resultat = {
            "n": n,
            "statut": "mesuré",
            "variables": mesurer_derive(preparer(pd.DataFrame(demandes)), reference),
        }
        with self._verrou:
            self._cache_derive = (version, resultat)
        return resultat


def indicateurs_llm(session: Session) -> dict[str, Any]:
    """Appels par alerte, rejet de A, routes, statuts, motifs et énergie, depuis la base."""
    n_explications = session.scalar(select(func.count(Explanation.id))) or 0
    # Une explication dégradée n'a appelé aucun modèle : la compter cacherait un problème.
    n_traitees = (
        session.scalar(select(func.count(Explanation.id)).where(Explanation.status != "degraded"))
        or 0
    )
    n_alertes = session.scalar(select(func.count(func.distinct(Explanation.alert_id)))) or 0
    n_appels = session.scalar(select(func.count(LlmCall.id))) or 0
    # A est appelé en premier ; un second appel (B) signifie que A a été rejeté.
    par_explication = (
        select(LlmCall.explanation_id, func.count(LlmCall.id).label("n"))
        .group_by(LlmCall.explanation_id)
        .subquery()
    )
    avec_a = session.scalar(select(func.count()).select_from(par_explication)) or 0
    rejets_a = (
        session.scalar(
            select(func.count()).select_from(par_explication).where(par_explication.c.n > 1)
        )
        or 0
    )

    def repartition(colonne: Any) -> dict[str, int]:
        lignes = session.execute(select(colonne, func.count()).group_by(colonne))
        return {str(cle): n for cle, n in lignes if cle is not None}

    n_kwh = session.scalar(select(func.count(LlmCall.kwh))) or 0
    n_stub = (
        session.scalar(select(func.count(LlmCall.id)).where(LlmCall.version == "factice")) or 0
    )
    if not n_kwh:
        kwh_statut = "à mesurer"
    else:
        kwh_statut = "mesuré" if n_kwh == n_appels else "partiel"
    return {
        "explications": n_explications,
        "alertes_expliquees": n_alertes,
        "appels_llm": n_appels,
        "appels_factices": n_stub,
        # Par explication demandée : une alerte interrogée deux fois compte pour deux.
        "appels_par_alerte": round(n_appels / n_traitees, 3) if n_traitees else None,
        "taux_rejet_a": round(rejets_a / avec_a, 4) if avec_a else None,
        "routes": repartition(Explanation.route),
        "statuts": repartition(Explanation.status),
        "motifs_rejet": repartition(Explanation.reject_reason),
        "tokens_entree": session.scalar(select(func.sum(LlmCall.tokens_in))) or 0,
        "tokens_sortie": session.scalar(select(func.sum(LlmCall.tokens_out))) or 0,
        "kwh": session.scalar(select(func.sum(LlmCall.kwh))) if n_kwh else None,
        "kwh_statut": kwh_statut,
    }


def comparer_aux_seuils(
    seuils: dict[str, Any],
    latences: dict[str, dict[str, float]],
    taux: tuple[int, float | None],
    derive: dict[str, Any],
    llm: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    """Liste des dépassements, avec l'action prévue par le dossier."""
    alertes: list[dict[str, Any]] = []

    def verifier(nom: str, valeur: float | None, seuil: float, action: str) -> None:
        if valeur is not None and valeur > seuil:
            alertes.append(
                {"indicateur": nom, "valeur": round(valeur, 4), "seuil": seuil, "action": action}
            )

    p95 = {route: m["p95_ms"] for route, m in latences.items()}
    verifier("p95_score_ms", p95.get("POST /score"), seuils["p95_score_ms"],
             "diagnostic ; mode dégradé si la lenteur persiste")
    verifier("p95_explain_ms", p95.get("POST /explain"), seuils["p95_explain_ms"],
             "diagnostic du serveur LLM")
    n, part = taux
    if n >= seuils["min_observations"]:
        verifier("taux_alertes", part, seuils["taux_alertes"], "revue du seuil avec le métier")
    for variable, m in derive["variables"].items():
        verifier(f"psi:{variable}", m["psi"], seuils["psi"], "analyse de dérive ; réentraînement")
        verifier(f"ks:{variable}", m["ks"], seuils["ks"], "analyse de dérive ; réentraînement")
    if llm:
        verifier("taux_rejet_a", llm["taux_rejet_a"], seuils["rejet_modele_a"],
                 "revoir le prompt ; forcer le modèle B")
        verifier("appels_par_alerte", llm["appels_par_alerte"], seuils["appels_llm_par_alerte"],
                 "A trop souvent rejeté : revoir le prompt ou le modèle A")
    return alertes
