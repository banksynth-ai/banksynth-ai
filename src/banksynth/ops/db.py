"""Connexion à la base : PostgreSQL en démo et en CI, SQLite pour les tests unitaires."""

from __future__ import annotations

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from banksynth.ops.tables import Base


def creer_moteur(url: str) -> Engine:
    if url.startswith("sqlite"):
        options: dict = {"connect_args": {"check_same_thread": False}}
        if ":memory:" in url or url == "sqlite://":
            options["poolclass"] = StaticPool  # une seule connexion, sinon la base disparaît
        moteur = create_engine(url, **options)

        @event.listens_for(moteur, "connect")
        def _cles_etrangeres(connexion, _):  # SQLite ignore les clés étrangères par défaut
            connexion.execute("PRAGMA foreign_keys=ON")

        return moteur
    # pool_pre_ping : une connexion coupée (redémarrage de PostgreSQL) est remplacée toute seule
    return create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3})


def creer_tables(moteur: Engine) -> None:
    Base.metadata.create_all(moteur)


def fabrique_sessions(moteur: Engine) -> sessionmaker[Session]:
    return sessionmaker(moteur, expire_on_commit=False)


def base_disponible(moteur: Engine) -> bool:
    try:
        with moteur.connect() as connexion:
            connexion.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
