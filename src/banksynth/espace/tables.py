"""Tables de l'espace collaborateurs. Les attributs Python suivent les noms JSON de la console."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from banksynth.ops.tables import Base, TypeJson, maintenant

ROLES = ("analyst", "supervisor", "auditor", "admin")


class Utilisateur(Base):
    __tablename__ = "utilisateurs"

    id: Mapped[int] = mapped_column(primary_key=True)
    nom: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    role: Mapped[str] = mapped_column(String(20))
    equipe: Mapped[str] = mapped_column(String(120), default="")
    telephone: Mapped[str | None] = mapped_column(String(40))
    photo: Mapped[str | None] = mapped_column(Text)  # data URL JPEG 256 px (≈ 20 ko)
    hash_mdp: Mapped[str] = mapped_column(String(200))
    statut: Mapped[str] = mapped_column(String(12), default="active")  # active | locked | disabled
    echecs: Mapped[int] = mapped_column(Integer, default=0)
    doit_changer: Mapped[bool] = mapped_column(Boolean, default=False)
    derniere_connexion: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    mdp_change_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class Jeton(Base):
    """Jetons (session, réinitialisation, invitation). Seule l'empreinte SHA-256 est gardée."""

    __tablename__ = "jetons"

    id: Mapped[int] = mapped_column(primary_key=True)
    utilisateur_id: Mapped[int] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), index=True
    )
    type: Mapped[str] = mapped_column(String(12))  # session | reinit | invitation
    empreinte: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expire_le: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    derniere_activite: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)
    utilise_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class Connexion(Base):
    __tablename__ = "connexions"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254))
    ok: Mapped[bool] = mapped_column(Boolean)
    motif: Mapped[str | None] = mapped_column(String(30))
    le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class DemandeReinit(Base):
    __tablename__ = "demandes_reinitialisation"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254))
    utilisateur_id: Mapped[int | None] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="SET NULL")
    )
    statut: Mapped[str] = mapped_column(String(12))  # envoyee | inconnu | terminee
    le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class Reglage(Base):
    """Réglages clé → JSON (politique de sécurité)."""

    __tablename__ = "reglages"

    cle: Mapped[str] = mapped_column(String(40), primary_key=True)
    valeur: Mapped[dict] = mapped_column(TypeJson)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    utilisateur_id: Mapped[int] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), index=True
    )
    titre: Mapped[str] = mapped_column(String(200))
    corps: Mapped[str] = mapped_column(Text, default="")
    lien: Mapped[str | None] = mapped_column(String(200))
    ton: Mapped[str] = mapped_column(String(10), default="brand")
    lue: Mapped[bool] = mapped_column(Boolean, default=False)
    le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class Courriel(Base):
    """Boîte d'envoi : chaque email est tracé (envoyé, en échec, ou SMTP non configuré)."""

    __tablename__ = "courriels"

    id: Mapped[int] = mapped_column(primary_key=True)
    destinataire: Mapped[str] = mapped_column(String(254))
    sujet: Mapped[str] = mapped_column(String(200))
    type: Mapped[str] = mapped_column(String(30))
    statut: Mapped[str] = mapped_column(String(16), default="en_attente")
    erreur: Mapped[str | None] = mapped_column(Text)
    le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class JournalAction(Base):
    __tablename__ = "journal_actions"

    id: Mapped[int] = mapped_column(primary_key=True)
    acteur: Mapped[str] = mapped_column(String(120))
    acteur_id: Mapped[int | None] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(200))
    cible: Mapped[str] = mapped_column(String(120))
    statut: Mapped[str] = mapped_column(String(12))  # ok | refusé | escaladé | info
    le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class Reclamation(Base):
    __tablename__ = "reclamations"

    num: Mapped[int] = mapped_column("id", primary_key=True)
    alertId: Mapped[str] = mapped_column("alerte", String(40))
    customer: Mapped[str] = mapped_column("client", String(200))
    channel: Mapped[str] = mapped_column("canal", String(12))
    reason: Mapped[str] = mapped_column("motif", Text)
    status: Mapped[str] = mapped_column("statut", String(12), default="nouvelle")
    owner: Mapped[str] = mapped_column("responsable", String(120), default="—")
    resolution: Mapped[str | None] = mapped_column(Text)
    due: Mapped[str] = mapped_column("echeance", String(10))
    createdBy: Mapped[int | None] = mapped_column("cree_par", Integer)
    createdAt: Mapped[datetime] = mapped_column(
        "cree_le", DateTime(timezone=True), default=maintenant
    )
    updatedAt: Mapped[datetime | None] = mapped_column("modifie_le", DateTime(timezone=True))


class Escalade(Base):
    __tablename__ = "escalades"

    num: Mapped[int] = mapped_column("id", primary_key=True)
    alertId: Mapped[str] = mapped_column("alerte", String(40))
    from_: Mapped[str] = mapped_column("demandeur", String(120))
    reason: Mapped[str] = mapped_column("motif", Text)
    status: Mapped[str] = mapped_column("statut", String(10), default="ouverte")
    decidedBy: Mapped[str | None] = mapped_column("decide_par", String(120))
    comment: Mapped[str | None] = mapped_column("commentaire", Text)
    createdBy: Mapped[int | None] = mapped_column("cree_par", Integer)
    createdAt: Mapped[datetime] = mapped_column(
        "cree_le", DateTime(timezone=True), default=maintenant
    )
    updatedAt: Mapped[datetime | None] = mapped_column("modifie_le", DateTime(timezone=True))


class Annonce(Base):
    __tablename__ = "annonces"

    num: Mapped[int] = mapped_column("id", primary_key=True)
    title: Mapped[str] = mapped_column("titre", String(200))
    body: Mapped[str] = mapped_column("texte", Text)
    level: Mapped[str] = mapped_column("niveau", String(12), default="info")
    author: Mapped[str] = mapped_column("auteur", String(120))
    pinned: Mapped[bool] = mapped_column("epinglee", Boolean, default=False)
    until: Mapped[str | None] = mapped_column("jusqu_au", String(10))
    createdBy: Mapped[int | None] = mapped_column("cree_par", Integer)
    createdAt: Mapped[datetime] = mapped_column(
        "cree_le", DateTime(timezone=True), default=maintenant
    )
    updatedAt: Mapped[datetime | None] = mapped_column("modifie_le", DateTime(timezone=True))


class NoteCas(Base):
    __tablename__ = "notes_cas"

    num: Mapped[int] = mapped_column("id", primary_key=True)
    alertId: Mapped[str] = mapped_column("alerte", String(40), index=True)
    author: Mapped[str] = mapped_column("auteur", String(120))
    text: Mapped[str] = mapped_column("texte", Text)
    createdBy: Mapped[int | None] = mapped_column("cree_par", Integer)
    createdAt: Mapped[datetime] = mapped_column(
        "cree_le", DateTime(timezone=True), default=maintenant
    )
    updatedAt: Mapped[datetime | None] = mapped_column("modifie_le", DateTime(timezone=True))
