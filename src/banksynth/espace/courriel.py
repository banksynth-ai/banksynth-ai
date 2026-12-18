"""Envoi des emails par SMTP (Gmail, Outlook, serveur de la banque ou Mailpit en local).

Réglages (variables d'environnement, ou fichier .env à la racine du dépôt) :
  BANKSYNTH_SMTP_HOST      ex. smtp.gmail.com ; vide = emails non envoyés mais tracés
  BANKSYNTH_SMTP_PORT      587 (STARTTLS) ou 465 (SSL) ou 1025 (Mailpit)
  BANKSYNTH_SMTP_USER      adresse du compte d'envoi
  BANKSYNTH_SMTP_PASSWORD  mot de passe d'application (jamais dans Git)
  BANKSYNTH_SMTP_FROM      expéditeur affiché, ex. "BankSynth <adresse@gmail.com>"
  BANKSYNTH_APP_URL        adresse de la console, pour les liens (ex. http://localhost:8080)

Chaque email est écrit dans la table `courriels` avec son statut : envoye, echec ou non_configure.
L'envoi se fait dans un fil séparé : une requête n'attend jamais le serveur SMTP.
"""

from __future__ import annotations

import html
import logging
import os
import re
import smtplib
import ssl
import threading
import time
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from pathlib import Path

from sqlalchemy.orm import Session, sessionmaker

from banksynth.espace.tables import Courriel

journal = logging.getLogger(__name__)
RACINE = Path(__file__).resolve().parents[3]


def charger_env_local(chemin: Path = RACINE / ".env") -> None:
    """Lit KEY=VALUE dans .env sans écraser les variables déjà définies (comme python-dotenv)."""
    if not chemin.exists():
        return
    for ligne in chemin.read_text(encoding="utf-8").splitlines():
        ligne = ligne.strip()
        if not ligne or ligne.startswith("#") or "=" not in ligne:
            continue
        cle, valeur = ligne.split("=", 1)
        os.environ.setdefault(cle.strip(), valeur.strip().strip('"').strip("'"))


@dataclass
class ConfigSmtp:
    hote: str
    port: int
    utilisateur: str
    mot_de_passe: str
    expediteur: str
    url_app: str

    @classmethod
    def depuis_environnement(cls) -> ConfigSmtp:
        charger_env_local()
        e = os.environ
        utilisateur = e.get("BANKSYNTH_SMTP_USER", "")
        return cls(
            hote=e.get("BANKSYNTH_SMTP_HOST", "").strip(),
            port=int(e.get("BANKSYNTH_SMTP_PORT", "587") or 587),
            utilisateur=utilisateur,
            mot_de_passe=e.get("BANKSYNTH_SMTP_PASSWORD", "").replace(" ", ""),
            expediteur=e.get("BANKSYNTH_SMTP_FROM", "")
            or formataddr(("BankSynth AI", utilisateur or "no-reply@banksynth.local")),
            url_app=e.get("BANKSYNTH_APP_URL", "http://localhost:8080").rstrip("/"),
        )

    @property
    def active(self) -> bool:
        return bool(self.hote)


def gabarit(titre: str, paragraphes: list[str], bouton: tuple[str, str] | None, pied: str) -> str:
    """Email HTML sobre, lisible dans Gmail et Outlook (tableaux et styles en ligne)."""
    corps = "".join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#1f2a44">{p}</p>'
        for p in paragraphes
    )
    cta = ""
    if bouton:
        texte, lien = bouton
        cta = (
            '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0">'
            f'<tr><td style="background:#1d4ed8;border-radius:8px"><a href="{html.escape(lien)}" '
            'style="display:inline-block;padding:12px 22px;color:#ffffff;font-weight:600;'
            f'font-size:15px;text-decoration:none;font-family:Arial,sans-serif">{html.escape(texte)}</a>'
            "</td></tr></table>"
            '<p style="margin:0 0 14px;font-size:12px;color:#5b6b8c">Si le bouton ne marche pas, '
            'copiez ce lien : <br><span style="word-break:break-all">'
            f"{html.escape(lien)}</span></p>"
        )
    return f"""<!doctype html><html><body style="margin:0;background:#eef2f8;padding:28px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;
border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif">
<tr><td style="background:#0b1730;padding:18px 28px;color:#ffffff;font-size:17px;font-weight:700">
BankSynth <span style="color:#7cc4ff;font-weight:400">· console anti-fraude</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:20px;color:#0b1730">{html.escape(titre)}</h1>
{corps}{cta}
</td></tr>
<tr><td style="padding:16px 28px;background:#f6f8fc;font-size:12px;color:#5b6b8c">{pied}</td></tr>
</table></td></tr></table></body></html>"""


class Messagerie:
    def __init__(self, sessions: sessionmaker[Session], config: ConfigSmtp | None = None) -> None:
        self.sessions = sessions
        self.config = config or ConfigSmtp.depuis_environnement()
        self.synchrone = False  # les tests envoient sans fil

    def lien(self, chemin: str) -> str:
        return f"{self.config.url_app}/#{chemin}"

    def envoyer(
        self,
        s: Session,
        destinataire: str,
        sujet: str,
        type_: str,
        titre: str,
        paragraphes: list[str],
        bouton: tuple[str, str] | None = None,
    ) -> int:
        """Trace l'email dans la session de la requête puis l'envoie en arrière-plan.

        Le fil attend un peu avant d'envoyer : la requête a le temps de valider sa transaction.
        """
        ligne = Courriel(
            destinataire=destinataire,
            sujet=sujet,
            type=type_,
            statut="en_attente" if self.config.active else "non_configure",
        )
        s.add(ligne)
        s.flush()
        ident = ligne.id
        if not self.config.active:
            journal.warning(
                "SMTP non configuré : email « %s » à %s non envoyé", sujet, destinataire
            )
            return ident
        pied = (
            "Message automatique de la console interne BankSynth. Ne répondez pas à cet email. "
            "Si vous n'êtes pas à l'origine de cette demande, prévenez l'équipe sécurité."
        )
        message = EmailMessage()
        message["Subject"] = sujet
        message["From"] = self.config.expediteur
        message["To"] = destinataire
        message["Message-ID"] = make_msgid(domain="banksynth.local")
        texte = "\n\n".join(
            re.sub(r"<[^>]+>", "", html.unescape(p).replace("<br>", "\n")) for p in paragraphes
        )
        if bouton:
            texte += f"\n\n{bouton[0]} : {bouton[1]}"
        message.set_content(texte)
        message.add_alternative(gabarit(titre, paragraphes, bouton, pied), subtype="html")
        if self.synchrone:
            self._transmettre(ident, message)
        else:
            threading.Thread(target=self._transmettre, args=(ident, message), daemon=True).start()
        return ident

    def _transmettre(self, ident: int, message: EmailMessage) -> None:
        if not self.synchrone:
            time.sleep(0.5)
        c = self.config
        statut, erreur = "envoye", None
        try:
            if c.port == 465:
                serveur = smtplib.SMTP_SSL(
                    c.hote, c.port, timeout=20, context=ssl.create_default_context()
                )
            else:
                serveur = smtplib.SMTP(c.hote, c.port, timeout=20)
                serveur.ehlo()
                if serveur.has_extn("starttls"):
                    serveur.starttls(context=ssl.create_default_context())
                    serveur.ehlo()
            with serveur:
                if c.utilisateur and c.mot_de_passe:
                    serveur.login(c.utilisateur, c.mot_de_passe)
                serveur.send_message(message)
            journal.info("Email envoyé à %s : %s", message["To"], message["Subject"])
        except Exception as exc:  # réseau, identifiants, refus du serveur
            statut, erreur = "echec", f"{type(exc).__name__}: {exc}"[:500]
            journal.error("Échec d'envoi à %s : %s", message["To"], erreur)
        with self.sessions.begin() as s:
            ligne = s.get(Courriel, ident)
            if ligne:
                ligne.statut, ligne.erreur = statut, erreur
