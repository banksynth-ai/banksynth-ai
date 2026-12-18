"""Mots de passe et jetons, avec la bibliothèque standard seulement.

- mots de passe : PBKDF2-HMAC-SHA256, 240 000 itérations, sel aléatoire de 16 octets ;
- jetons : 32 octets aléatoires envoyés au client, seule leur empreinte SHA-256 est en base.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets

ITERATIONS = 240_000

POLITIQUE_DEFAUT = {
    "maxFailed": 3,
    "idleMinutes": 15,
    "minLength": 10,
    "forceChangeOnReset": True,
    "passwordDays": 90,
}


def hacher(mot_de_passe: str) -> str:
    sel = secrets.token_bytes(16)
    cle = hashlib.pbkdf2_hmac("sha256", mot_de_passe.encode(), sel, ITERATIONS)
    b64 = base64.b64encode
    return f"pbkdf2_sha256${ITERATIONS}${b64(sel).decode()}${b64(cle).decode()}"


def verifier(mot_de_passe: str, stocke: str) -> bool:
    try:
        _, iterations, sel, cle = stocke.split("$")
        calcule = hashlib.pbkdf2_hmac(
            "sha256", mot_de_passe.encode(), base64.b64decode(sel), int(iterations)
        )
        return hmac.compare_digest(calcule, base64.b64decode(cle))
    except (ValueError, TypeError):
        return False


def nouveau_jeton() -> tuple[str, str]:
    """Renvoie (jeton en clair pour le client, empreinte à stocker)."""
    jeton = secrets.token_urlsafe(32)
    return jeton, empreinte(jeton)


def empreinte(jeton: str) -> str:
    return hashlib.sha256(jeton.encode()).hexdigest()


def erreurs_mot_de_passe(mot_de_passe: str, politique: dict) -> list[str]:
    """Mêmes règles que la liste affichée dans la console."""
    erreurs = []
    if len(mot_de_passe) < int(politique.get("minLength", 10)):
        erreurs.append(f"{politique.get('minLength', 10)} caractères minimum")
    if not (re.search(r"[A-Z]", mot_de_passe) and re.search(r"[a-z]", mot_de_passe)):
        erreurs.append("majuscules et minuscules")
    if not re.search(r"\d", mot_de_passe):
        erreurs.append("au moins un chiffre")
    if not re.search(r"[^A-Za-z0-9]", mot_de_passe):
        erreurs.append("au moins un symbole")
    return erreurs


def mot_de_passe_temporaire() -> str:
    """12 caractères lisibles (sans 0/O ni 1/l) : majuscule, minuscule, chiffre et symbole."""
    maj, minu, chif, sym = (
        "ABCDEFGHJKLMNPQRSTUVWXYZ",
        "abcdefghijkmnpqrstuvwxyz",
        "23456789",
        "#@%+=!",
    )
    tirage = [secrets.choice(maj), secrets.choice(minu), secrets.choice(chif), secrets.choice(sym)]
    tirage += [secrets.choice(maj + minu + chif) for _ in range(8)]
    secrets.SystemRandom().shuffle(tirage)
    return "".join(tirage)
