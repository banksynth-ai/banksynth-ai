"""Data contracts: test cases (alerts) and the JSON answer expected from the LLM."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Effect = Literal["augmente", "diminue"]
Expected = Literal["explain", "abstain", "escalate"]
Category = Literal["usuel", "complexe", "source_absente", "contradictoire", "injection", "sensible"]


class ShapFactor(BaseModel):
    """One contribution of the top-5 SHAP of an alert."""

    feature: str
    value: float | int | str
    shap: float

    @property
    def effect(self) -> Effect:
        return "augmente" if self.shap > 0 else "diminue"


class Case(BaseModel):
    """A frozen test case: one alert of the detector, with its context."""

    case_id: str
    category: Category
    expected: Expected
    critical: bool = False
    score: float = Field(ge=0, le=1)
    features: dict[str, float | int | str] = Field(default_factory=dict)
    shap_top5: list[ShapFactor] = Field(default_factory=list)
    question: str | None = None
    min_factors: int = 1
    note: str = ""


class CitedFactor(BaseModel):
    model_config = ConfigDict(extra="forbid")
    feature: str
    value: float | int | str
    effect: Effect


class LLMAnswer(BaseModel):
    """Contract of the LLM output. Anything else is rejected."""

    model_config = ConfigDict(extra="forbid")
    abstain: bool
    escalate_human: bool
    explanation: str
    cited_factors: list[CitedFactor]
