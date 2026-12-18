"""Comptes collaborateurs (M4) : connexion, mot de passe oublié par email, profil, administration.

Règles de sécurité :
- même réponse que le compte existe ou non (pas d'énumération des adresses) ;
- verrouillage après N échecs (politique modifiable par l'administrateur) ;
- liens de réinitialisation à usage unique, valables 30 minutes ; invitations valables 48 heures ;
- toute réinitialisation ferme les sessions ouvertes du compte.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, update

from api.espace_deps import (
    MessagerieDep,
    Moi,
    RouteValidee,
    SessionEspace,
    exiger,
    ident_utilisateur,
    iso,
    journaliser,
    maintenant,
    notifier,
    num_utilisateur,
    par_roles,
    politique,
    utc,
)
from banksynth.espace.securite import empreinte as empreinte_jeton
from banksynth.espace.securite import (
    erreurs_mot_de_passe,
    hacher,
    mot_de_passe_temporaire,
    nouveau_jeton,
    verifier,
)
from banksynth.espace.tables import (
    ROLES,
    Connexion,
    Courriel,
    DemandeReinit,
    Jeton,
    Reglage,
    Utilisateur,
)

router = APIRouter(tags=["comptes"], route_class=RouteValidee)
Admin = Annotated[Utilisateur, Depends(exiger("admin"))]
NOMS_ROLES = {
    "analyst": "Analyste",
    "supervisor": "Superviseur",
    "auditor": "Auditeur",
    "admin": "Administrateur",
}
DUREE_SESSION = timedelta(hours=10)
DUREE_REINIT = timedelta(minutes=30)
DUREE_INVITATION = timedelta(hours=48)


def profil(u: Utilisateur) -> dict[str, Any]:
    return {
        "id": ident_utilisateur(u),
        "name": u.nom,
        "email": u.email,
        "role": u.role,
        "team": u.equipe,
        "phone": u.telephone,
        "photo": u.photo,
        "status": u.statut,
        "failed": u.echecs,
        "mustChange": u.doit_changer,
        "lastLogin": iso(u.derniere_connexion),
        "createdAt": iso(u.cree_le),
    }


class EntreeConnexion(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)


class EntreeEmail(BaseModel):
    email: str = Field(max_length=254)


class EntreeReinit(BaseModel):
    token: str = Field(max_length=100)
    password: str = Field(max_length=200)


class EntreeChangement(BaseModel):
    current: str = Field(max_length=200)
    next: str = Field(max_length=200)


class EntreeProfil(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    team: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    photo: str | None = Field(default=None, max_length=400_000)  # "" = supprimer


class EntreeUtilisateur(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    role: str
    team: str = Field(default="", max_length=120)


class EntreeModif(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    email: str | None = Field(default=None, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    role: str | None = None
    team: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    status: str | None = None


def _norme(email: str) -> str:
    return email.strip().lower()


def _fermer_sessions(s, u: Utilisateur) -> None:
    s.execute(
        update(Jeton)
        .where(Jeton.utilisateur_id == u.id, Jeton.utilise_le.is_(None))
        .values(utilise_le=maintenant())
    )


def _lien_reinit(s, msg, u: Utilisateur, type_: str) -> str:
    """Crée un jeton à usage unique et envoie le lien par email. Renvoie le lien."""
    s.execute(
        update(Jeton)
        .where(
            Jeton.utilisateur_id == u.id,
            Jeton.type.in_(["reinit", "invitation"]),
            Jeton.utilise_le.is_(None),
        )
        .values(utilise_le=maintenant())
    )
    jeton, emp = nouveau_jeton()
    duree = DUREE_INVITATION if type_ == "invitation" else DUREE_REINIT
    s.add(Jeton(utilisateur_id=u.id, type=type_, empreinte=emp, expire_le=maintenant() + duree))
    lien = msg.lien(f"/nouveau-mot-de-passe?token={jeton}")
    if type_ == "invitation":
        msg.envoyer(
            s,
            u.email,
            "Votre accès à la console BankSynth",
            "invitation",
            f"Bienvenue {u.nom}",
            [
                (
                    f"Un compte <b>{NOMS_ROLES[u.role]}</b> vient d'être créé pour vous sur la "
                    f"console anti-fraude."
                ),
                "Choisissez votre mot de passe avec le bouton ci-dessous. Le lien est "
                "valable 48 heures "
                "et ne marche qu'une fois.",
            ],
            ("Choisir mon mot de passe", lien),
        )
    else:
        msg.envoyer(
            s,
            u.email,
            "Réinitialisation de votre mot de passe",
            "reinitialisation",
            "Réinitialiser votre mot de passe",
            [
                f"Bonjour {u.nom},",
                "Une réinitialisation du mot de passe a été demandée pour votre compte. "
                "Le lien est valable 30 minutes et ne marche qu'une fois.",
                "Si vous n'avez rien demandé, ignorez cet email : votre mot de passe "
                "actuel reste valable.",
            ],
            ("Choisir un nouveau mot de passe", lien),
        )
    return lien


# ------------------------------------------------------------------ connexion
@router.post("/auth/connexion")
def connexion(entree: EntreeConnexion, s: SessionEspace, msg: MessagerieDep) -> Any:
    email = _norme(entree.email)
    pol = politique(s)
    u = s.scalar(select(Utilisateur).where(Utilisateur.email == email))

    def refus(raison: str, **extra: Any) -> JSONResponse:
        s.add(Connexion(email=email, ok=False, motif=raison))
        return JSONResponse({"detail": {"raison": raison, **extra}}, status_code=401)

    if u is None:
        verifier(
            entree.password, "pbkdf2_sha256$240000$AAAA$AAAA"
        )  # même durée que pour un vrai compte
        return refus("unknown")
    if u.statut in ("disabled", "locked"):
        return refus(u.statut)
    if not verifier(entree.password, u.hash_mdp):
        u.echecs += 1
        if u.echecs >= int(pol["maxFailed"]):
            u.statut = "locked"
            journaliser(
                s, "Sécurité", f"compte verrouillé après {u.echecs} échecs", u.email, "refusé"
            )
            admins = par_roles(s, "admin")
            notifier(s, admins, "Compte verrouillé", u.email, "/admin", "error")
            msg.envoyer(
                s,
                u.email,
                "Votre compte BankSynth est verrouillé",
                "verrouillage",
                "Compte verrouillé",
                [
                    f"Bonjour {u.nom},",
                    f"Votre compte a été verrouillé après {u.echecs} mots de passe faux.",
                    "Pour le débloquer, réinitialisez votre mot de passe ou contactez "
                    "l'administrateur.",
                ],
                ("Réinitialiser mon mot de passe", msg.lien("/mot-de-passe-oublie")),
            )
            for a in admins:
                msg.envoyer(
                    s,
                    a.email,
                    f"Compte verrouillé : {u.email}",
                    "alerte_admin",
                    "Compte verrouillé",
                    [
                        (
                            f"Le compte <b>{u.email}</b> ({u.nom}) a été verrouillé après "
                            f"{u.echecs} échecs de connexion."
                        )
                    ],
                    ("Ouvrir l'administration", msg.lien("/admin")),
                )
            return refus("locked")
        return refus("bad_password", left=int(pol["maxFailed"]) - u.echecs)

    u.echecs, u.derniere_connexion = 0, maintenant()
    jeton, emp = nouveau_jeton()
    s.add(
        Jeton(
            utilisateur_id=u.id,
            type="session",
            empreinte=emp,
            expire_le=maintenant() + DUREE_SESSION,
        )
    )
    s.add(Connexion(email=email, ok=True))
    expire = bool(
        u.mdp_change_le
        and maintenant() - utc(u.mdp_change_le) > timedelta(days=int(pol["passwordDays"]))
    )
    return {
        "token": jeton,
        "user": profil(u) | {"mustChange": u.doit_changer or expire},
        "policy": pol,
    }


@router.post("/auth/deconnexion", status_code=204)
def deconnexion(u: Moi, s: SessionEspace) -> None:
    _fermer_sessions(s, u)


@router.get("/auth/moi")
def moi(u: Moi, s: SessionEspace) -> dict[str, Any]:
    return {"user": profil(u), "policy": politique(s)}


@router.patch("/auth/moi")
def modifier_moi(entree: EntreeProfil, u: Moi, s: SessionEspace) -> dict[str, Any]:
    if entree.name is not None:
        u.nom = entree.name.strip()
    if entree.team is not None:
        u.equipe = entree.team.strip()
    if entree.phone is not None:
        u.telephone = entree.phone.strip() or None
    if entree.photo is not None:
        if entree.photo and not entree.photo.startswith("data:image/"):
            raise HTTPException(422, "La photo doit être une image")
        u.photo = entree.photo or None
    return profil(u)


@router.post("/auth/mot-de-passe")
def changer_mot_de_passe(
    entree: EntreeChangement, u: Moi, s: SessionEspace, msg: MessagerieDep
) -> dict[str, bool]:
    if not verifier(entree.current, u.hash_mdp):
        raise HTTPException(400, {"raison": "mot_de_passe_actuel_faux"})
    if erreurs := erreurs_mot_de_passe(entree.next, politique(s)):
        raise HTTPException(422, {"raison": "politique", "erreurs": erreurs})
    if verifier(entree.next, u.hash_mdp):
        raise HTTPException(422, {"raison": "identique"})
    u.hash_mdp, u.doit_changer, u.mdp_change_le = hacher(entree.next), False, maintenant()
    journaliser(s, u, "mot de passe changé", u.email)
    msg.envoyer(
        s,
        u.email,
        "Votre mot de passe a été modifié",
        "confirmation",
        "Mot de passe modifié",
        [
            f"Bonjour {u.nom},",
            "Le mot de passe de votre compte vient d'être modifié.",
            "Si ce n'est pas vous, prévenez immédiatement l'administrateur.",
        ],
    )
    return {"ok": True}


@router.post("/auth/mot-de-passe-oublie", status_code=202)
def mot_de_passe_oublie(
    entree: EntreeEmail, s: SessionEspace, msg: MessagerieDep
) -> dict[str, bool]:
    """Réponse identique dans tous les cas. Trois demandes au plus par adresse et par 15 min."""
    email = _norme(entree.email)
    recentes = s.scalar(
        select(func.count(DemandeReinit.id)).where(
            DemandeReinit.email == email, DemandeReinit.le > maintenant() - timedelta(minutes=15)
        )
    )
    if recentes >= 3:
        return {"ok": True}
    u = s.scalar(select(Utilisateur).where(Utilisateur.email == email))
    if u is None or u.statut == "disabled":
        s.add(DemandeReinit(email=email, statut="inconnu"))
        return {"ok": True}
    s.add(DemandeReinit(email=email, utilisateur_id=u.id, statut="envoyee"))
    _lien_reinit(s, msg, u, "reinit")
    notifier(
        s,
        par_roles(s, "admin"),
        "Demande de réinitialisation",
        email,
        "/admin?tab=demandes",
        "warning",
    )
    return {"ok": True}


def _jeton_valide(s, jeton: str) -> Jeton:
    j = s.scalar(
        select(Jeton).where(
            Jeton.empreinte == empreinte_jeton(jeton), Jeton.type.in_(["reinit", "invitation"])
        )
    )
    if j is None or j.utilise_le is not None or utc(j.expire_le) < maintenant():
        raise HTTPException(400, {"raison": "lien_invalide"})
    return j


@router.get("/auth/lien/{jeton}")
def verifier_lien(jeton: str, s: SessionEspace) -> dict[str, Any]:
    j = _jeton_valide(s, jeton)
    u = s.get(Utilisateur, j.utilisateur_id)
    return {"email": u.email, "name": u.nom, "type": j.type, "policy": politique(s)}


@router.post("/auth/reinitialiser")
def reinitialiser(entree: EntreeReinit, s: SessionEspace, msg: MessagerieDep) -> dict[str, Any]:
    j = _jeton_valide(s, entree.token)
    if erreurs := erreurs_mot_de_passe(entree.password, politique(s)):
        raise HTTPException(422, {"raison": "politique", "erreurs": erreurs})
    u = s.get(Utilisateur, j.utilisateur_id)
    j.utilise_le = maintenant()
    _fermer_sessions(s, u)
    u.hash_mdp, u.echecs, u.doit_changer, u.mdp_change_le = (
        hacher(entree.password),
        0,
        False,
        maintenant(),
    )
    if u.statut == "locked":
        u.statut = "active"
    s.execute(
        update(DemandeReinit)
        .where(DemandeReinit.utilisateur_id == u.id, DemandeReinit.statut == "envoyee")
        .values(statut="terminee")
    )
    journaliser(s, u, "mot de passe réinitialisé par lien email", u.email)
    msg.envoyer(
        s,
        u.email,
        "Votre mot de passe a été modifié",
        "confirmation",
        "Mot de passe modifié",
        [
            f"Bonjour {u.nom},",
            "Votre nouveau mot de passe est enregistré. Vous pouvez vous connecter.",
            "Si ce n'est pas vous, prévenez immédiatement l'administrateur.",
        ],
        ("Se connecter", msg.lien("/connexion")),
    )
    return {"ok": True, "email": u.email}


@router.get("/auth/politique")
def lire_politique(s: SessionEspace) -> dict[str, Any]:
    return politique(s)


# ------------------------------------------------------------------ administration
@router.get("/admin/utilisateurs")
def lister_utilisateurs(_: Admin, s: SessionEspace) -> list[dict[str, Any]]:
    return [profil(u) for u in s.scalars(select(Utilisateur).order_by(Utilisateur.id))]


@router.get("/annuaire")
def annuaire(_: Moi, s: SessionEspace) -> list[dict[str, Any]]:
    """Noms et rôles des collègues actifs (pour attribuer un dossier), sans coordonnées."""
    return [
        {"id": ident_utilisateur(u), "name": u.nom, "role": u.role, "photo": u.photo}
        for u in s.scalars(
            select(Utilisateur).where(Utilisateur.statut == "active").order_by(Utilisateur.nom)
        )
    ]


@router.post("/admin/utilisateurs", status_code=201)
def creer_utilisateur(
    entree: EntreeUtilisateur, admin: Admin, s: SessionEspace, msg: MessagerieDep
) -> dict[str, Any]:
    if entree.role not in ROLES:
        raise HTTPException(422, "Rôle inconnu")
    email = _norme(entree.email)
    if s.scalar(select(Utilisateur).where(Utilisateur.email == email)):
        raise HTTPException(409, {"raison": "email_existe"})
    temporaire = mot_de_passe_temporaire()
    u = Utilisateur(
        nom=entree.name.strip(),
        email=email,
        role=entree.role,
        equipe=entree.team.strip(),
        hash_mdp=hacher(temporaire),
        doit_changer=True,  # le mot de passe temporaire doit être changé à la première connexion
    )
    s.add(u)
    s.flush()
    msg.envoyer(
        s,
        u.email,
        "Votre compte BankSynth est créé",
        "invitation",
        f"Bienvenue {u.nom}",
        [
            "Votre compte sur la console anti-fraude BankSynth vient d'être créé par "
            f"{admin.nom}, administrateur.",
            f"<b>Identifiant :</b> {u.email}<br><b>Rôle :</b> {NOMS_ROLES[u.role]}"
            + (f"<br><b>Équipe :</b> {u.equipe}" if u.equipe else ""),
            f'<b>Mot de passe temporaire :</b> <code style="font-size:16px">{temporaire}</code>',
            "À la première connexion, la console vous demandera de choisir votre propre mot de "
            "passe. Ne transférez pas cet email, supprimez-le une fois le mot de passe changé.",
        ],
        ("Se connecter à la console", msg.lien("/connexion")),
    )
    journaliser(s, admin, f"compte créé ({NOMS_ROLES[u.role]})", email)
    # Sans SMTP (démo hors ligne), l'administrateur voit le mot de passe temporaire.
    return {
        "user": profil(u),
        "emailSent": msg.config.active,
        "tempPassword": None if msg.config.active else temporaire,
    }


@router.patch("/admin/utilisateurs/{ident}")
def modifier_utilisateur(
    ident: str, entree: EntreeModif, admin: Admin, s: SessionEspace, msg: MessagerieDep
) -> dict[str, Any]:
    u = s.get(Utilisateur, num_utilisateur(ident))
    if u is None:
        raise HTTPException(404, "Utilisateur introuvable")
    if u.id == admin.id and (
        entree.role not in (None, "admin") or entree.status not in (None, "active")
    ):
        raise HTTPException(409, {"raison": "soi_meme"})
    changes = []
    if entree.email is not None and _norme(entree.email) != u.email:
        email = _norme(entree.email)
        if s.scalar(select(Utilisateur).where(Utilisateur.email == email)):
            raise HTTPException(409, {"raison": "email_existe"})
        ancien_email, u.email = u.email, email
        changes.append("email")
        # La nouvelle adresse reçoit la confirmation, l'ancienne est prévenue (vol de compte).
        msg.envoyer(
            s,
            email,
            "Votre adresse de connexion a changé",
            "email_modifie",
            "Nouvelle adresse de connexion",
            [
                f"Bonjour {u.nom},",
                f"L'administrateur a changé l'adresse de votre compte : connectez-vous "
                f"désormais avec <b>{email}</b>. Votre mot de passe ne change pas.",
            ],
            ("Se connecter", msg.lien("/connexion")),
        )
        msg.envoyer(
            s,
            ancien_email,
            "Votre adresse de connexion a changé",
            "email_modifie",
            "Adresse de connexion modifiée",
            [
                f"Bonjour {u.nom},",
                f"Votre compte utilise maintenant l'adresse {email}. "
                "Si vous n'êtes pas au courant, prévenez immédiatement l'équipe sécurité.",
            ],
        )
    if entree.role is not None and entree.role != u.role:
        if entree.role not in ROLES:
            raise HTTPException(422, "Rôle inconnu")
        ancien, u.role = u.role, entree.role
        _fermer_sessions(s, u)  # les droits changent : nouvelle connexion obligatoire
        changes.append(f"rôle {NOMS_ROLES[ancien]} → {NOMS_ROLES[u.role]}")
        msg.envoyer(
            s,
            u.email,
            "Votre rôle a changé",
            "role",
            "Nouveau rôle",
            [
                f"Bonjour {u.nom},",
                f"Votre rôle sur la console est maintenant <b>{NOMS_ROLES[u.role]}</b>.",
                "Reconnectez-vous pour voir vos nouvelles pages.",
            ],
            ("Se connecter", msg.lien("/connexion")),
        )
    if entree.status is not None and entree.status != u.statut:
        if entree.status not in ("active", "locked", "disabled"):
            raise HTTPException(422, "Statut inconnu")
        u.statut = entree.status
        if u.statut == "active":
            u.echecs = 0
        else:
            _fermer_sessions(s, u)
        changes.append(f"statut {u.statut}")
    for champ, attr in (("name", "nom"), ("team", "equipe"), ("phone", "telephone")):
        valeur = getattr(entree, champ)
        if valeur is not None:
            setattr(u, attr, valeur.strip())
    journaliser(
        s, admin, "compte modifié" + (f" ({', '.join(changes)})" if changes else ""), u.email
    )
    return profil(u)


@router.delete("/admin/utilisateurs/{ident}", status_code=204)
def supprimer_utilisateur(ident: str, admin: Admin, s: SessionEspace) -> None:
    u = s.get(Utilisateur, num_utilisateur(ident))
    if u is None:
        raise HTTPException(404, "Utilisateur introuvable")
    if u.id == admin.id:
        raise HTTPException(409, {"raison": "soi_meme"})
    journaliser(s, admin, "compte supprimé", u.email)
    s.execute(delete(Jeton).where(Jeton.utilisateur_id == u.id))
    s.delete(u)


@router.post("/admin/utilisateurs/{ident}/reinitialiser")
def envoyer_lien(ident: str, admin: Admin, s: SessionEspace, msg: MessagerieDep) -> dict[str, Any]:
    u = s.get(Utilisateur, num_utilisateur(ident))
    if u is None:
        raise HTTPException(404, "Utilisateur introuvable")
    lien = _lien_reinit(s, msg, u, "reinit")
    s.execute(
        update(DemandeReinit)
        .where(DemandeReinit.utilisateur_id == u.id, DemandeReinit.statut == "envoyee")
        .values(statut="terminee")
    )
    journaliser(s, admin, "lien de réinitialisation envoyé", u.email)
    # Sans SMTP (démo hors ligne), l'administrateur reçoit le lien pour le transmettre lui-même.
    return {
        "emailSent": msg.config.active,
        "email": u.email,
        "link": None if msg.config.active else lien,
    }


@router.get("/admin/connexions")
def connexions(_: Admin, s: SessionEspace) -> list[dict[str, Any]]:
    lignes = s.scalars(select(Connexion).order_by(Connexion.id.desc()).limit(200))
    return [
        {"id": c.id, "at": iso(c.le), "email": c.email, "ok": c.ok, "reason": c.motif}
        for c in lignes
    ]


@router.get("/admin/demandes")
def demandes(_: Admin, s: SessionEspace) -> list[dict[str, Any]]:
    statut = {"envoyee": "pending", "terminee": "done", "inconnu": "unknown"}
    lignes = s.scalars(select(DemandeReinit).order_by(DemandeReinit.id.desc()).limit(100))
    return [
        {
            "id": d.id,
            "email": d.email,
            "userId": f"U{d.utilisateur_id}" if d.utilisateur_id else None,
            "at": iso(d.le),
            "status": statut.get(d.statut, d.statut),
        }
        for d in lignes
    ]


@router.get("/admin/courriels")
def courriels(_: Admin, s: SessionEspace, msg: MessagerieDep) -> dict[str, Any]:
    lignes = s.scalars(select(Courriel).order_by(Courriel.id.desc()).limit(100))
    return {
        "smtp": {"configured": msg.config.active, "host": msg.config.hote or None},
        "items": [
            {
                "id": c.id,
                "to": c.destinataire,
                "subject": c.sujet,
                "type": c.type,
                "status": c.statut,
                "error": c.erreur,
                "at": iso(c.le),
            }
            for c in lignes
        ],
    }


@router.get("/admin/politique")
def politique_admin(_: Admin, s: SessionEspace) -> dict[str, Any]:
    return politique(s)


class EntreePolitique(BaseModel):
    maxFailed: int = Field(ge=3, le=10)
    idleMinutes: int = Field(ge=5, le=120)
    minLength: int = Field(ge=8, le=32)
    forceChangeOnReset: bool
    passwordDays: int = Field(ge=30, le=365)


@router.put("/admin/politique")
def modifier_politique(entree: EntreePolitique, admin: Admin, s: SessionEspace) -> dict[str, Any]:
    r = s.get(Reglage, "politique")
    if r is None:
        r = Reglage(cle="politique", valeur={})
        s.add(r)
    r.valeur = entree.model_dump()
    journaliser(s, admin, "politique de sécurité modifiée", "plateforme")
    return r.valeur
