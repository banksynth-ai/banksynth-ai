"""Travail d'équipe entre les rôles (M4) : réclamations, escalades, annonces, notes, journal.

Qui fait quoi (séparation des tâches, comme dans une banque) :
- réclamation client : l'analyste la saisit, le superviseur l'attribue et la clôt,
  l'auditeur la lit ;
- escalade : l'analyste la demande, le superviseur bloque ou lève, l'auditeur la lit ;
- annonce : l'administrateur la publie, tout le monde la lit ;
- note de dossier : analyste et superviseur écrivent, chacun modifie seulement les siennes.
L'administrateur (DSI) ne voit aucun dossier client.
Chaque événement crée une notification dans la console et un email au bon destinataire.
"""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_, select, update

from api.espace_deps import (
    MessagerieDep,
    Moi,
    RouteValidee,
    SessionEspace,
    exiger,
    iso,
    journaliser,
    maintenant,
    notifier,
    par_nom,
    par_roles,
)
from banksynth.espace.tables import (
    Annonce,
    Escalade,
    JournalAction,
    NoteCas,
    Notification,
    Reclamation,
    Utilisateur,
)

router = APIRouter(tags=["espace"], route_class=RouteValidee)

Metier = Annotated[Utilisateur, Depends(exiger("analyst", "supervisor", "auditor"))]
Acteur = Annotated[Utilisateur, Depends(exiger("analyst", "supervisor"))]
Superviseur = Annotated[Utilisateur, Depends(exiger("supervisor"))]
Admin = Annotated[Utilisateur, Depends(exiger("admin"))]


def _num(ident: str) -> int:
    try:
        return int(ident.rsplit("-", 1)[-1])
    except ValueError as e:
        raise HTTPException(404, "Introuvable") from e


def _ligne(obj: Any, prefixe: str, champs: list[str]) -> dict[str, Any]:
    d: dict[str, Any] = {
        "id": f"{prefixe}-{obj.num}",
        "createdAt": iso(obj.createdAt),
        "updatedAt": iso(obj.updatedAt),
    }
    for c in champs:
        v = getattr(obj, c)
        d[c.rstrip("_")] = iso(v) if isinstance(v, datetime) else v
    d["createdBy"] = f"U{obj.createdBy}" if getattr(obj, "createdBy", None) else None
    return d


# ================================================================== réclamations
CH_RCL = ["alertId", "customer", "channel", "reason", "status", "owner", "resolution", "due"]
Canal = Literal["agence", "telephone", "appli", "courrier"]
StatutRcl = Literal["nouvelle", "en_cours", "acceptee", "rejetee"]


class EntreeReclamation(BaseModel):
    alertId: str = Field(min_length=1, max_length=40)
    customer: str = Field(min_length=2, max_length=200)
    channel: Canal
    reason: str = Field(min_length=5, max_length=4000)
    due: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    owner: str = Field(default="—", max_length=120)
    status: StatutRcl = "nouvelle"


class ModifReclamation(BaseModel):
    alertId: str | None = Field(default=None, max_length=40)
    customer: str | None = Field(default=None, max_length=200)
    channel: Canal | None = None
    reason: str | None = Field(default=None, max_length=4000)
    due: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    owner: str | None = Field(default=None, max_length=120)
    status: StatutRcl | None = None
    resolution: str | None = Field(default=None, max_length=4000)


def _peut_voir_rcl(u: Utilisateur, r: Reclamation) -> bool:
    return u.role in ("supervisor", "auditor") or r.createdBy == u.id or r.owner == u.nom


@router.get("/reclamations")
def lister_reclamations(u: Metier, s: SessionEspace) -> list[dict[str, Any]]:
    q = select(Reclamation).order_by(Reclamation.num.desc())
    if u.role == "analyst":
        q = q.where(or_(Reclamation.createdBy == u.id, Reclamation.owner == u.nom))
    return [_ligne(r, "RCL", CH_RCL) for r in s.scalars(q)]


@router.post("/reclamations", status_code=201)
def creer_reclamation(
    e: EntreeReclamation, u: Acteur, s: SessionEspace, msg: MessagerieDep
) -> dict[str, Any]:
    r = Reclamation(**e.model_dump(), createdBy=u.id)
    if u.role == "analyst":
        r.owner, r.status = "—", "nouvelle"  # l'attribution revient au superviseur
    s.add(r)
    s.flush()
    ident = f"RCL-{r.num}"
    journaliser(s, u, "réclamation créée", ident)
    sups = [x for x in par_roles(s, "supervisor") if x.id != u.id]
    notifier(
        s,
        sups,
        f"Nouvelle réclamation {ident}",
        f"{r.customer} · alerte {r.alertId}",
        "/reclamations",
        "warning",
    )
    for x in sups:
        msg.envoyer(
            s,
            x.email,
            f"Nouvelle réclamation client {ident}",
            "reclamation",
            f"Réclamation {ident} à attribuer",
            [
                f"<b>{u.nom}</b> a enregistré une réclamation sur l'alerte <b>{r.alertId}</b>.",
                f"Client : {r.customer} · canal : {r.channel} · échéance : {r.due}.",
                f"Motif : {r.reason}",
            ],
            ("Ouvrir les réclamations", msg.lien("/reclamations")),
        )
    _attribuer(s, msg, r, u, None)
    return _ligne(r, "RCL", CH_RCL)


def _attribuer(s, msg, r: Reclamation, auteur: Utilisateur, ancien: str | None) -> None:
    if r.owner in (None, "—", ancien):
        return
    cible = par_nom(s, r.owner)
    if cible is None or cible.id == auteur.id:
        return
    ident = f"RCL-{r.num}"
    notifier(
        s,
        [cible],
        f"Réclamation {ident} attribuée",
        f"par {auteur.nom} · échéance {r.due}",
        "/reclamations",
        "brand",
    )
    msg.envoyer(
        s,
        cible.email,
        f"Réclamation {ident} vous est attribuée",
        "attribution",
        f"Réclamation {ident}",
        [
            f"{auteur.nom} vous a attribué la réclamation <b>{ident}</b> (alerte {r.alertId}).",
            f"Échéance de réponse au client : <b>{r.due}</b>.",
            f"Motif : {r.reason}",
        ],
        ("Traiter la réclamation", msg.lien("/reclamations")),
    )


@router.patch("/reclamations/{ident}")
def modifier_reclamation(
    ident: str, e: ModifReclamation, u: Acteur, s: SessionEspace, msg: MessagerieDep
) -> dict[str, Any]:
    r = s.get(Reclamation, _num(ident))
    if r is None or not _peut_voir_rcl(u, r):
        raise HTTPException(404, "Réclamation introuvable")
    patch = e.model_dump(exclude_unset=True)
    if u.role == "analyst":
        if r.createdBy != u.id and r.owner != u.nom:
            raise HTTPException(403, {"raison": "role_insuffisant"})
        # L'analyste complète son dossier ; attribuer et clore restent au superviseur.
        patch = {
            k: v
            for k, v in patch.items()
            if k in ("customer", "channel", "reason", "alertId", "resolution")
        }
    ancien_owner, ancien_statut = r.owner, r.status
    for k, v in patch.items():
        setattr(r, k, v)
    r.updatedAt = maintenant()
    journaliser(s, u, f"réclamation modifiée ({r.status})", f"RCL-{r.num}")
    _attribuer(s, msg, r, u, ancien_owner)
    if r.status != ancien_statut and r.status in ("acceptee", "rejetee") and r.createdBy:
        auteur = s.get(Utilisateur, r.createdBy)
        if auteur and auteur.id != u.id:
            verdict = "acceptée" if r.status == "acceptee" else "rejetée"
            notifier(
                s,
                [auteur],
                f"Réclamation RCL-{r.num} {verdict}",
                r.resolution or "",
                "/reclamations",
                "success" if r.status == "acceptee" else "warning",
            )
            msg.envoyer(
                s,
                auteur.email,
                f"Réclamation RCL-{r.num} {verdict}",
                "reclamation_close",
                f"Réclamation {verdict}",
                [
                    f"{u.nom} a clos la réclamation <b>RCL-{r.num}</b> (alerte {r.alertId}).",
                    f"Réponse au client : {r.resolution or '—'}",
                ],
                ("Voir la réclamation", msg.lien("/reclamations")),
            )
    return _ligne(r, "RCL", CH_RCL)


@router.delete("/reclamations/{ident}", status_code=204)
def supprimer_reclamation(ident: str, u: Superviseur, s: SessionEspace) -> None:
    r = s.get(Reclamation, _num(ident))
    if r is None:
        raise HTTPException(404, "Réclamation introuvable")
    journaliser(s, u, "réclamation supprimée", f"RCL-{r.num}")
    s.delete(r)


# ================================================================== escalades
CH_ESC = ["alertId", "from_", "reason", "status", "decidedBy", "comment"]


class EntreeEscalade(BaseModel):
    alertId: str = Field(min_length=1, max_length=40)
    reason: str = Field(min_length=5, max_length=4000)


class DecisionEscalade(BaseModel):
    status: Literal["bloque", "leve", "ouverte"]
    comment: str = Field(min_length=3, max_length=4000)


@router.get("/escalades")
def lister_escalades(u: Metier, s: SessionEspace) -> list[dict[str, Any]]:
    q = select(Escalade).order_by(Escalade.num.desc())
    if u.role == "analyst":
        q = q.where(or_(Escalade.createdBy == u.id, Escalade.from_ == u.nom))
    return [_ligne(x, "ESC", CH_ESC) for x in s.scalars(q)]


@router.post("/escalades", status_code=201)
def creer_escalade(
    e: EntreeEscalade, u: Acteur, s: SessionEspace, msg: MessagerieDep
) -> dict[str, Any]:
    x = Escalade(alertId=e.alertId, reason=e.reason, from_=u.nom, createdBy=u.id)
    s.add(x)
    s.flush()
    ident = f"ESC-{x.num}"
    journaliser(s, u, "escalade demandée", e.alertId, "escaladé")
    sups = [v for v in par_roles(s, "supervisor") if v.id != u.id]
    notifier(s, sups, f"Nouvelle escalade sur {e.alertId}", u.nom, "/escalades", "warning")
    for v in sups:
        msg.envoyer(
            s,
            v.email,
            f"Escalade {ident} : alerte {e.alertId} à valider",
            "escalade",
            f"Escalade {ident}",
            [
                f"<b>{u.nom}</b> demande votre décision sur l'alerte <b>{e.alertId}</b>.",
                f"Motif : {e.reason}",
                "Bloquer un compte reste une décision humaine : l'agent IA ne peut pas le faire.",
            ],
            ("Décider", msg.lien("/escalades")),
        )
    return _ligne(x, "ESC", CH_ESC)


@router.patch("/escalades/{ident}")
def decider_escalade(
    ident: str, d: DecisionEscalade, u: Superviseur, s: SessionEspace, msg: MessagerieDep
) -> dict[str, Any]:
    x = s.get(Escalade, _num(ident))
    if x is None:
        raise HTTPException(404, "Escalade introuvable")
    x.status, x.comment, x.updatedAt = d.status, d.comment, maintenant()
    x.decidedBy = None if d.status == "ouverte" else u.nom
    verdict = {"bloque": "blocage confirmé", "leve": "levée", "ouverte": "rouverte"}[d.status]
    journaliser(s, u, f"escalade {verdict}", x.alertId, "ok")
    demandeur = s.get(Utilisateur, x.createdBy) if x.createdBy else par_nom(s, x.from_)
    destinataires = [v for v in [demandeur, *par_roles(s, "auditor")] if v and v.id != u.id]
    notifier(
        s,
        destinataires,
        f"Escalade {x.alertId} : {verdict}",
        f"{u.nom} · {d.comment}",
        "/escalades",
        "error" if d.status == "bloque" else "success",
    )
    if demandeur and demandeur.id != u.id:
        msg.envoyer(
            s,
            demandeur.email,
            f"Escalade ESC-{x.num} : {verdict}",
            "escalade_decision",
            f"Décision sur {x.alertId}",
            [
                (
                    f"{u.nom} a traité votre escalade sur l'alerte <b>{x.alertId}</b> : "
                    f"<b>{verdict}</b>."
                ),
                f"Commentaire : {d.comment}",
            ],
            ("Voir l'escalade", msg.lien("/escalades")),
        )
    return _ligne(x, "ESC", CH_ESC)


@router.delete("/escalades/{ident}", status_code=204)
def supprimer_escalade(ident: str, u: Acteur, s: SessionEspace) -> None:
    """Le superviseur supprime ; l'analyste retire seulement sa propre demande encore ouverte."""
    x = s.get(Escalade, _num(ident))
    if x is None:
        raise HTTPException(404, "Escalade introuvable")
    if u.role == "analyst" and (
        x.status != "ouverte" or (x.createdBy != u.id and x.from_ != u.nom)
    ):
        raise HTTPException(403, {"raison": "role_insuffisant"})
    journaliser(s, u, "escalade supprimée", x.alertId)
    s.delete(x)


# ================================================================== annonces
CH_ANN = ["title", "body", "level", "author", "pinned", "until"]


class EntreeAnnonce(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3, max_length=4000)
    level: Literal["info", "maintenance", "urgent"] = "info"
    pinned: bool = False
    until: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class ModifAnnonce(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    body: str | None = Field(default=None, min_length=3, max_length=4000)
    level: Literal["info", "maintenance", "urgent"] | None = None
    pinned: bool | None = None
    until: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


@router.get("/annonces")
def lister_annonces(_: Moi, s: SessionEspace) -> list[dict[str, Any]]:
    q = select(Annonce).order_by(Annonce.pinned.desc(), Annonce.num.desc())
    return [_ligne(a, "ANN", CH_ANN) for a in s.scalars(q)]


@router.post("/annonces", status_code=201)
def creer_annonce(
    e: EntreeAnnonce, u: Admin, s: SessionEspace, msg: MessagerieDep
) -> dict[str, Any]:
    a = Annonce(**e.model_dump(), author=u.nom, createdBy=u.id)
    s.add(a)
    s.flush()
    journaliser(s, u, f"annonce publiée ({a.level})", f"ANN-{a.num}")
    tous = [
        v
        for v in s.scalars(select(Utilisateur).where(Utilisateur.statut == "active"))
        if v.id != u.id
    ]
    ton = {"urgent": "error", "maintenance": "warning"}.get(a.level, "brand")
    notifier(s, tous, a.title, a.body[:180], "/dashboard", ton)
    if a.level in ("urgent", "maintenance"):  # les simples infos restent dans la console
        for v in tous:
            msg.envoyer(
                s,
                v.email,
                f"[{a.level.capitalize()}] {a.title}",
                "annonce",
                a.title,
                [a.body, f"Publié par {u.nom}, équipe plateforme."],
                ("Ouvrir la console", msg.lien("/dashboard")),
            )
    return _ligne(a, "ANN", CH_ANN)


@router.patch("/annonces/{ident}")
def modifier_annonce(ident: str, e: ModifAnnonce, u: Admin, s: SessionEspace) -> dict[str, Any]:
    a = s.get(Annonce, _num(ident))
    if a is None:
        raise HTTPException(404, "Annonce introuvable")
    for k, v in e.model_dump(exclude_unset=True).items():
        setattr(a, k, v)
    a.updatedAt = maintenant()
    journaliser(s, u, "annonce modifiée", f"ANN-{a.num}")
    return _ligne(a, "ANN", CH_ANN)


@router.delete("/annonces/{ident}", status_code=204)
def supprimer_annonce(ident: str, u: Admin, s: SessionEspace) -> None:
    a = s.get(Annonce, _num(ident))
    if a is None:
        raise HTTPException(404, "Annonce introuvable")
    journaliser(s, u, "annonce supprimée", f"ANN-{a.num}")
    s.delete(a)


# ================================================================== notes de dossier
CH_NOTE = ["alertId", "author", "text"]


class EntreeNote(BaseModel):
    alertId: str = Field(min_length=1, max_length=40)
    text: str = Field(min_length=1, max_length=4000)


class ModifNote(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


@router.get("/notes")
def lister_notes(
    _: Metier, s: SessionEspace, alerte: str | None = Query(default=None, max_length=40)
) -> list[dict[str, Any]]:
    q = select(NoteCas).order_by(NoteCas.num.desc())
    if alerte:
        q = q.where(NoteCas.alertId == alerte)
    return [_ligne(n, "N", CH_NOTE) for n in s.scalars(q.limit(500))]


@router.post("/notes", status_code=201)
def creer_note(e: EntreeNote, u: Acteur, s: SessionEspace) -> dict[str, Any]:
    n = NoteCas(alertId=e.alertId, text=e.text, author=u.nom, createdBy=u.id)
    s.add(n)
    s.flush()
    journaliser(s, u, "note ajoutée", e.alertId)
    return _ligne(n, "N", CH_NOTE)


def _ma_note(s, ident: str, u: Utilisateur) -> NoteCas:
    n = s.get(NoteCas, _num(ident))
    if n is None:
        raise HTTPException(404, "Note introuvable")
    if n.createdBy != u.id and n.author != u.nom:
        raise HTTPException(403, {"raison": "pas_votre_note"})
    return n


@router.patch("/notes/{ident}")
def modifier_note(ident: str, e: ModifNote, u: Acteur, s: SessionEspace) -> dict[str, Any]:
    n = _ma_note(s, ident, u)
    n.text, n.updatedAt = e.text, maintenant()
    journaliser(s, u, "note modifiée", n.alertId)
    return _ligne(n, "N", CH_NOTE)


@router.delete("/notes/{ident}", status_code=204)
def supprimer_note(ident: str, u: Acteur, s: SessionEspace) -> None:
    n = _ma_note(s, ident, u)
    journaliser(s, u, "note supprimée", n.alertId)
    s.delete(n)


# ================================================================== notifications
class EntreeNotification(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(default="", max_length=1000)
    to: str | None = Field(default=None, max_length=200)
    tone: Literal["brand", "error", "warning", "success"] = "brand"
    roles: list[Literal["analyst", "supervisor", "auditor", "admin"]] | None = None


@router.get("/notifications")
def mes_notifications(u: Moi, s: SessionEspace) -> list[dict[str, Any]]:
    q = (
        select(Notification)
        .where(Notification.utilisateur_id == u.id)
        .order_by(Notification.id.desc())
        .limit(40)
    )
    return [
        {
            "id": n.id,
            "title": n.titre,
            "body": n.corps,
            "to": n.lien,
            "tone": n.ton,
            "unread": not n.lue,
            "at": iso(n.le),
        }
        for n in s.scalars(q)
    ]


@router.post("/notifications", status_code=201)
def envoyer_notification(e: EntreeNotification, u: Moi, s: SessionEspace) -> dict[str, int]:
    """Événement de la console (décision, explication...) : vers les rôles visés, ou vers soi."""
    cibles = par_roles(s, *e.roles) if e.roles else [u]
    notifier(s, cibles, e.title, e.body, e.to, e.tone)
    return {"envoyees": len(cibles)}


@router.post("/notifications/lues", status_code=204)
def tout_lire(u: Moi, s: SessionEspace) -> None:
    s.execute(update(Notification).where(Notification.utilisateur_id == u.id).values(lue=True))


@router.post("/notifications/{ident}/lue", status_code=204)
def lire(ident: int, u: Moi, s: SessionEspace) -> None:
    s.execute(
        update(Notification)
        .where(Notification.id == ident, Notification.utilisateur_id == u.id)
        .values(lue=True)
    )


# ================================================================== journal d'audit
SYSTEMES = {"Assistant", "Agent", "Règles", "Monitoring"}


class EntreeJournal(BaseModel):
    action: str = Field(min_length=1, max_length=200)
    target: str = Field(min_length=1, max_length=120)
    status: Literal["ok", "refusé", "escaladé", "info"] = "ok"
    actor: str | None = Field(default=None, max_length=120)


@router.get("/journal")
def lire_journal(u: Moi, s: SessionEspace) -> list[dict[str, Any]]:
    q = select(JournalAction).order_by(JournalAction.id.desc()).limit(300)
    if u.role == "analyst":  # l'analyste voit ses actions et celles des systèmes
        q = q.where(or_(JournalAction.acteur_id == u.id, JournalAction.acteur.in_(SYSTEMES)))
    return [
        {
            "id": j.id,
            "time": iso(j.le),
            "actor": j.acteur,
            "action": j.action,
            "target": j.cible,
            "status": j.statut,
        }
        for j in s.scalars(q)
    ]


@router.post("/journal", status_code=201)
def ecrire_journal(e: EntreeJournal, u: Moi, s: SessionEspace) -> dict[str, bool]:
    """L'acteur est l'utilisateur connecté, sauf pour les systèmes (assistant, agent, règles)."""
    if e.actor in SYSTEMES:
        s.add(JournalAction(acteur=e.actor, action=e.action, cible=e.target, statut=e.status))
    else:
        journaliser(s, u, e.action, e.target, e.status)
    return {"ok": True}
