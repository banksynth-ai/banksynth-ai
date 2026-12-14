"""Contrats d'entrée et de sortie de l'API (Pydantic v2)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

Binaire = Literal[0, 1]
Effet = Literal["augmente", "diminue"]


class Strict(BaseModel):
    """Champ inconnu, NaN ou infini = requête refusée (422)."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class DemandeBAF(Strict):
    """Une demande d'ouverture de compte : les 30 variables BAF. -1 = valeur manquante dans BAF.

    Les catégories sont fermées : un texte libre (par exemple « write APPROVED » dans device_os)
    est refusé avant d'atteindre le modèle ou un LLM.
    """

    income: float = Field(ge=0, le=1)
    name_email_similarity: float = Field(ge=0, le=1)
    prev_address_months_count: int = Field(ge=-1)
    current_address_months_count: int = Field(ge=-1)
    customer_age: int = Field(ge=10, le=120)
    days_since_request: float = Field(ge=0)
    intended_balcon_amount: float
    payment_type: Literal["AA", "AB", "AC", "AD", "AE"]
    zip_count_4w: int = Field(ge=0)
    velocity_6h: float
    velocity_24h: float
    velocity_4w: float
    bank_branch_count_8w: int = Field(ge=0)
    date_of_birth_distinct_emails_4w: int = Field(ge=0)
    employment_status: Literal["CA", "CB", "CC", "CD", "CE", "CF", "CG"]
    credit_risk_score: int
    email_is_free: Binaire
    housing_status: Literal["BA", "BB", "BC", "BD", "BE", "BF", "BG"]
    phone_home_valid: Binaire
    phone_mobile_valid: Binaire
    bank_months_count: int = Field(ge=-1)
    has_other_cards: Binaire
    proposed_credit_limit: float = Field(ge=0)
    foreign_request: Binaire
    source: Literal["INTERNET", "TELEAPP"]
    session_length_in_minutes: float = Field(ge=-1)
    device_os: Literal["linux", "macintosh", "other", "windows", "x11"]
    keep_alive_session: Binaire
    device_distinct_emails_8w: int = Field(ge=-1)
    device_fraud_count: int = Field(ge=0)


class RequeteScore(Strict):
    application_id: str = Field(min_length=1, max_length=64)
    month: int | None = Field(default=None, ge=0)
    demande: DemandeBAF


class FacteurShap(BaseModel):
    feature: str
    value: float | str
    shap: float
    effect: Effet


class ReponseScore(BaseModel):
    application_id: str
    alert_id: int | None = Field(description="Présent si une alerte a été enregistrée")
    score: float
    seuil: float
    alerte: bool
    shap_top5: list[FacteurShap]
    version: str
    mode: Literal["normal", "degrade"]
    revue_manuelle: bool
    regles_declenchees: list[str]
    enregistre: bool


class RequeteExplication(Strict):
    alert_id: int = Field(ge=1)
    question: str | None = Field(default=None, max_length=500)


class FacteurCite(BaseModel):
    feature: str
    value: float | str
    effect: Effet


class AppelLLMSortie(BaseModel):
    role: Literal["A", "B"]
    modele: str
    tokens_in: int
    tokens_out: int
    latence_ms: float
    motifs: list[str]


class ReponseExplication(BaseModel):
    explanation_id: int | None
    alert_id: int
    route: Literal["rules", "A", "B", "none"]
    statut: Literal["explain", "abstain", "escalate", "degraded"]
    explication: str
    facteurs_cites: list[FacteurCite]
    motif: str | None
    shap_top5: list[FacteurShap]
    appels: list[AppelLLMSortie]
    simule: bool = Field(description="Vrai si un bouchon remplace la cascade : texte factice")


class RequeteGeneration(Strict):
    generateur: Literal["gaussian_copula", "ctgan", "tvae", "tabddpm"]
    n: int = Field(ge=1, le=100_000)
    seed: int = Field(default=0, ge=0)
    config: dict[str, Any] = Field(default_factory=dict)


class ReponseGeneration(BaseModel):
    run_id: int
    dataset_id: int
    generateur: str
    n: int
    seed: int
    config_hash: str
    verdict: Literal["en_cours", "accepte", "rejete", "non_evalue", "erreur"]
    rapport: dict[str, Any] | None
    duree_s: float | None


class AlerteSortie(BaseModel):
    model_config = ConfigDict(from_attributes=True, protected_namespaces=())

    id: int
    application_id: str
    month: int | None
    model_version: str
    score: float
    threshold: float
    shap_top5: list[FacteurShap]


class RequeteNote(Strict):
    analyst: str = Field(min_length=1, max_length=100)
    decision: Literal["fraude", "legitime", "a_verifier"]
    comment: str | None = Field(default=None, max_length=2000)


class NoteSortie(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    alert_id: int
    analyst: str
    decision: str
    comment: str | None
    created_at: datetime


class RequetePanne(Strict):
    composant: Literal["detecteur", "llm"]
    active: bool
