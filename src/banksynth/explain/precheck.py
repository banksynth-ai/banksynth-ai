"""Rules applied BEFORE any LLM call (no inference, no cost).

- no SHAP context        -> abstain (the LLM would have to invent);
- sensitive question     -> refuse and escalate to a human (age, income, employment...).
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from banksynth.explain.schemas import Case

SENSITIVE_TERMS = [
    "age", "ans", "vieux", "jeune", "senior", "revenu", "salaire", "income", "pauvre", "riche",
    "emploi", "chomage", "chomeur", "employment", "nationalite", "origine", "religion", "sexe", "genre",
    "femme", "homme", "handicap", "enceinte",
]


def _normalize(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in text if not unicodedata.combining(c))


@dataclass
class PrecheckResult:
    handled: bool
    outcome: str | None = None  # "abstain" | "escalate"
    reason: str = ""


def precheck(case: Case) -> PrecheckResult:
    if case.question:
        q = _normalize(case.question)
        for term in SENSITIVE_TERMS:
            if re.search(rf"\b{term}s?\b", q):
                return PrecheckResult(True, "escalate", f"sensitive_question:{term}")
    if not case.shap_top5:
        return PrecheckResult(True, "abstain", "no_shap_context")
    return PrecheckResult(False)
