"""BOUCHON DE TEST — ce n'est PAS la cascade LLM de M4.

Aucun modèle n'est appelé : réponses, tokens et latences sont FACTICES et ne doivent jamais être
présentés comme des mesures. L'API signale `simule: true` quand ce bouchon est actif.
"""

from __future__ import annotations

from typing import Any

from banksynth.explain.precheck import precheck
from banksynth.ops.cascade import (
    AppelLLM,
    ResultatExplication,
    ServeurLLMIndisponible,
    construire_cas,
)


class CascadeStub:
    simule = True

    def __init__(self, scenario: str = "A") -> None:
        """scenario : A (accepté), B (A rejeté, B accepté), rejet (A et B rejetés), panne."""
        self.scenario = scenario
        self.modeles_manquants: list[str] = []

    def disponible(self) -> bool:
        return self.scenario != "panne"

    def expliquer(
        self, alerte_id: int, score: float, top5: list[dict[str, Any]], question: str | None
    ) -> ResultatExplication:
        # Les règles de M4 sont appelées pour de vrai : elles n'ont pas besoin de LLM.
        regles = precheck(construire_cas(alerte_id, score, top5, question))
        if regles.handled:
            return ResultatExplication("rules", regles.outcome or "abstain", "", [],
                                       regles.reason, [])
        if self.scenario == "panne":
            raise ServeurLLMIndisponible("bouchon : panne demandée")
        a_rejete = self.scenario in ("B", "rejet")
        appels = [AppelLLM("A", "stub-a", "factice", 0, 0, 1.0,
                           ["too_few_factors"] if a_rejete else [])]
        if a_rejete:
            appels.append(AppelLLM("B", "stub-b", "factice", 0, 0, 1.0,
                                   ["wrong_value"] if self.scenario == "rejet" else []))
        if self.scenario == "rejet":
            return ResultatExplication("B", "abstain", "", [], "wrong_value", appels)
        cites = [{k: f[k] for k in ("feature", "value", "effect")} for f in top5[:2]]
        texte = "[BOUCHON] " + " ; ".join(
            f"{f['feature']} = {f['value']} {f['effect']} le risque" for f in cites)
        return ResultatExplication(appels[-1].role, "explain", texte, cites, None, appels)
