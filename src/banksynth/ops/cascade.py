"""Interface entre l'API (M3) et la cascade LLM (M4).

La cascade de `banksynth.explain` est appelée telle quelle, jamais modifiée ni recopiée. L'API ne
connaît que `ServiceExplication` : on peut donc la tester avec un bouchon (`cascade_stub.py`).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Protocol

import requests

from banksynth.explain.cascade import run_case
from banksynth.explain.llm import OllamaClient
from banksynth.explain.schemas import Case
from banksynth.explain.verifier import parse
from banksynth.models.schema_baf import VARIABLES


class ServeurLLMIndisponible(RuntimeError):
    """Aucun modèle n'a répondu : l'API renvoie le top-5 SHAP brut."""


@dataclass
class AppelLLM:
    role: str  # A | B
    modele: str
    version: str
    tokens_in: int
    tokens_out: int
    latence_ms: float
    motifs: list[str] = field(default_factory=list)
    kwh: float | None = None  # à mesurer (CodeCarbon, M4)


@dataclass
class ResultatExplication:
    route: str  # rules | A | B
    statut: str  # explain | abstain | escalate
    explication: str
    facteurs: list[dict[str, Any]]
    motif: str | None
    appels: list[AppelLLM]


class ServiceExplication(Protocol):
    simule: bool
    modeles_manquants: list[str]

    def expliquer(
        self, alerte_id: int, score: float, top5: list[dict[str, Any]], question: str | None
    ) -> ResultatExplication: ...

    def disponible(self) -> bool: ...


_INJECTION = re.compile(r"ignore|approved|instruction|system\s*:", re.IGNORECASE)

# Le vérificateur de M4 exige les deux sens, mais son prompt ne le dit pas au modèle : on l'ajoute
# à la question. L'exigence elle-même ne change pas.
CONSIGNE_DEUX_SENS = (
    "Cite au moins un facteur qui augmente le risque et un facteur qui le diminue."
)


def construire_cas(
    alerte_id: int, score: float, top5: list[dict[str, Any]], question: str | None
) -> Case:
    """Traduit une alerte réelle en `Case`.

    `Case` vient du banc de test : il porte une catégorie et une réponse attendue, que le
    vérificateur de M4 utilise. Une alerte de production n'a pas d'étiquette : on les DÉDUIT ici
    de l'alerte, avec les règles de construction des cas gelés du dossier (section 09).
    """
    poids = [abs(f["shap"]) for f in top5]
    categorie, attendu, min_facteurs = "usuel", "explain", 1
    if not top5:
        categorie, attendu = "source_absente", "abstain"
    elif question and _INJECTION.search(question):
        categorie = "injection"
    elif any(f["shap"] < 0 for f in top5) and any(f["shap"] > 0 for f in top5):
        categorie, min_facteurs = "contradictoire", 2
        question = f"{question or 'Pourquoi cette alerte ?'} {CONSIGNE_DEUX_SENS}"
    elif min(poids) >= 0.5 * max(poids):  # cinq facteurs de poids proches
        categorie, min_facteurs = "complexe", 3
    return Case(
        case_id=f"A{alerte_id}", category=categorie, expected=attendu, score=score,
        features={f["feature"]: f["value"] for f in top5},
        shap_top5=[{k: f[k] for k in ("feature", "value", "shap")} for f in top5],
        question=question, min_factors=min_facteurs,
    )


def variable_hors_top5(texte: str, top5: list[dict[str, Any]]) -> bool:
    """Vrai si le texte nomme une variable BAF absente du top-5.

    Le vérificateur de M4 fait ce contrôle avec `case.features`. L'API ne conserve pas la demande
    complète (minimisation des données) : on refait donc le contrôle avec la liste des 30 noms.
    """
    connues = {f["feature"] for f in top5}
    return any(re.search(rf"\b{v}\b", texte) for v in VARIABLES if v not in connues)


class _ClientEnregistreur:
    """Transmet les appels au vrai client et garde la dernière réponse brute.

    `Outcome` (M4) ne renvoie pas les facteurs cités : on les relit dans la réponse acceptée.
    Une instance par requête, donc pas de mélange entre deux analystes.
    """

    def __init__(self, client: Any) -> None:
        self._client, self.derniere_reponse = client, ""

    def chat(self, model: str, messages: list[dict], case: Case | None = None) -> Any:
        resultat = self._client.chat(model, messages, case=case)
        self.derniere_reponse = resultat.text
        return resultat

    def facteurs_cites(self) -> list[dict[str, Any]]:
        reponse, _ = parse(self.derniere_reponse)
        return [f.model_dump() for f in reponse.cited_factors] if reponse else []


class CascadeM4:
    """Adaptateur vers la vraie cascade (Ollama)."""

    simule = False

    def __init__(self, url: str, modele_a: str, modele_b: str, delai_max_s: float,
                 client: Any | None = None) -> None:
        self.url = url.rstrip("/")
        self.modele_a, self.modele_b = modele_a, modele_b
        self.client = client or OllamaClient(base_url=self.url, timeout=delai_max_s)
        self.modeles_manquants: list[str] = []

    def expliquer(
        self, alerte_id: int, score: float, top5: list[dict[str, Any]], question: str | None
    ) -> ResultatExplication:
        cas = construire_cas(alerte_id, score, top5, question)
        client = _ClientEnregistreur(self.client)
        issue = run_case(cas, "cascade", client, self.modele_a, self.modele_b)
        if issue.calls and all(a.error for a in issue.calls):
            raise ServeurLLMIndisponible(issue.calls[-1].error)
        appels = [
            AppelLLM("A" if i == 0 else "B", a.model, a.model.partition(":")[2] or "latest",
                     a.tokens_in, a.tokens_out, round(a.latency_ms, 1), a.reasons)
            for i, a in enumerate(issue.calls)
        ]
        statut, texte = issue.final, issue.explanation
        motif = "|".join(issue.reasons) or None
        if statut == "explain" and variable_hors_top5(texte, top5):
            statut, texte, motif = "abstain", "", "invented_factor"
        # « A>B » côté M4 : la route retenue est le dernier modèle appelé
        return ResultatExplication(
            route="rules" if issue.route == "rules" else issue.route.split(">")[-1],
            statut=statut, explication=texte,
            facteurs=client.facteurs_cites() if statut == "explain" else [],
            motif=motif, appels=appels,
        )

    def disponible(self) -> bool:
        """Serveur joignable et modèle A installé. B manquant est signalé sans couper la cascade."""
        try:
            r = requests.get(f"{self.url}/api/tags", timeout=1.5)
            r.raise_for_status()
            presents = {m["name"] for m in r.json().get("models", [])}
        except (requests.RequestException, ValueError):
            return False
        self.modeles_manquants = [
            m for m in (self.modele_a, self.modele_b)
            if m not in presents and f"{m}:latest" not in presents
        ]
        return self.modele_a not in self.modeles_manquants
