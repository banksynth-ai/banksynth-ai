"""Smoke test après un déploiement : moins d'une minute, sans LLM obligatoire.

    python scripts/m3_smoke.py --api http://localhost:8000

Code de sortie 0 si la version peut rester en service, 1 sinon. Un LLM en panne n'est pas bloquant :
le mode dégradé est prévu. Un détecteur ou une base en panne l'est.
"""

from __future__ import annotations

import argparse
import sys

import requests
from m3_tester_vps import DEMANDE


def controler(api: str) -> list[str]:
    """Liste des problèmes bloquants (vide = version acceptée)."""
    problemes = []
    sante = requests.get(f"{api}/health", timeout=10).json()
    for nom in ("detecteur", "base"):
        if sante["services"][nom]["etat"] != "ok":
            problemes.append(f"{nom} en panne")
    r = requests.post(f"{api}/score", timeout=30, json={
        "application_id": "SMOKE", "month": 6, "demande": DEMANDE})
    if r.status_code != 200:
        return [*problemes, f"/score répond {r.status_code}"]
    score = r.json()
    if score["mode"] != "normal":
        problemes.append("score calculé par les règles de secours")
    if not score["enregistre"] or score["alert_id"] is None:
        problemes.append("alerte attendue mais non enregistrée")
    elif len(score["shap_top5"]) != 5:
        problemes.append("top-5 SHAP incomplet")
    if not r.headers.get("X-Request-ID"):
        problemes.append("identifiant de requête absent")
    if requests.get(f"{api}/metrics", timeout=30).status_code != 200:
        problemes.append("/metrics en erreur")
    return problemes


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--api", default="http://localhost:8000")
    try:
        problemes = controler(p.parse_args().api.rstrip("/"))
    except requests.RequestException as e:
        problemes = [f"API injoignable ({type(e).__name__})"]
    print("Smoke test OK" if not problemes else "Smoke test ÉCHEC : " + " ; ".join(problemes))
    return 1 if problemes else 0


if __name__ == "__main__":
    sys.exit(main())
