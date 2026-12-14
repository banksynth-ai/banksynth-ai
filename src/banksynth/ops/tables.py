"""Les sept tables du dossier (figure 4), en SQLAlchemy 2.

JSON devient JSONB sur PostgreSQL et reste du JSON simple sur SQLite (tests unitaires).
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

TypeJson = JSON().with_variant(JSONB(), "postgresql")


def maintenant() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class GenerationRun(Base):
    __tablename__ = "generation_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    generator: Mapped[str] = mapped_column(String(50))
    config_hash: Mapped[str] = mapped_column(String(64))
    seed: Mapped[int] = mapped_column(Integer)
    n_rows: Mapped[int] = mapped_column(Integer)
    duration_s: Mapped[float | None] = mapped_column(Float)
    kwh: Mapped[float | None] = mapped_column(Float)  # None = à mesurer
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class SyntheticDataset(Base):
    __tablename__ = "synthetic_datasets"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("generation_runs.id"), index=True)
    path: Mapped[str | None] = mapped_column(Text)
    n_rows: Mapped[int | None] = mapped_column(Integer)
    # en_cours | accepte | rejete | non_evalue | erreur
    gate_verdict: Mapped[str] = mapped_column(String(20), default="en_cours")
    gate_report: Mapped[dict[str, Any] | None] = mapped_column(TypeJson)
    run: Mapped[GenerationRun] = relationship()


class Experiment(Base):
    __tablename__ = "experiments"

    id: Mapped[int] = mapped_column(primary_key=True)
    # NULL pour E1 et E2 : aucun jeu synthétique
    dataset_id: Mapped[int | None] = mapped_column(ForeignKey("synthetic_datasets.id"))
    model: Mapped[str] = mapped_column(String(100))
    seed: Mapped[int] = mapped_column(Integer)
    pr_auc: Mapped[float] = mapped_column(Float)
    recall_5fpr: Mapped[float] = mapped_column(Float)
    fpr_ratio_age: Mapped[float | None] = mapped_column(Float)


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[str] = mapped_column(String(64), index=True)
    month: Mapped[int | None] = mapped_column(Integer)
    model_version: Mapped[str] = mapped_column(String(100))
    score: Mapped[float] = mapped_column(Float)
    threshold: Mapped[float] = mapped_column(Float)
    shap_top5: Mapped[list[dict[str, Any]]] = mapped_column(TypeJson)


class Explanation(Base):
    __tablename__ = "explanations"

    id: Mapped[int] = mapped_column(primary_key=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id"), index=True)
    route: Mapped[str] = mapped_column(String(10))  # rules | A | B | none
    status: Mapped[str] = mapped_column(String(20))  # explain | abstain | escalate | degraded
    reject_reason: Mapped[str | None] = mapped_column(Text)
    cited_factors: Mapped[list[dict[str, Any]]] = mapped_column(TypeJson)
    calls: Mapped[list[LlmCall]] = relationship(cascade="all, delete-orphan")


class LlmCall(Base):
    __tablename__ = "llm_calls"

    id: Mapped[int] = mapped_column(primary_key=True)
    explanation_id: Mapped[int] = mapped_column(ForeignKey("explanations.id"), index=True)
    model: Mapped[str] = mapped_column(String(100))
    version: Mapped[str] = mapped_column(String(100))
    tokens_in: Mapped[int] = mapped_column(Integer)
    tokens_out: Mapped[int] = mapped_column(Integer)
    latency_ms: Mapped[float] = mapped_column(Float)
    kwh: Mapped[float | None] = mapped_column(Float)  # None = à mesurer


class ReviewNote(Base):
    __tablename__ = "review_notes"

    id: Mapped[int] = mapped_column(primary_key=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id"), index=True)
    analyst: Mapped[str] = mapped_column(String(100))
    decision: Mapped[str] = mapped_column(String(20))  # fraude | legitime | a_verifier
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)
