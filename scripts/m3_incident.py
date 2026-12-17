"""Incident contrôlé : on arrête de vrais conteneurs, l'API doit détecter, se replier et reprendre.

    python scripts/m3_incident.py --ollama ollama --sortie incident.json

Trois pannes : serveur LLM (arrêt du conteneur), PostgreSQL (arrêt du conteneur), détecteur (panne
simulée par /ops/panne). Les délais sont mesurés depuis l'arrêt. Aucune alerte n'est créée à la
main : elles viennent de la surveillance de l'API, lues dans /metrics.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import requests
from m3_tester_vps import DEMANDE

DELAI_MAX_S = 90


class Incident:
    def __init__(self, api: str) -> None:
        self.api = api
        self.alert_id = self.scorer()["alert_id"]

    def scorer(self) -> dict[str, Any]:
        r = requests.post(f"{self.api}/score", timeout=30, json={
            "application_id": "INCIDENT", "month": 6, "demande": DEMANDE})
        return r.json() | {"http": r.status_code, "requete_id": r.headers["X-Request-ID"]}

    def expliquer(self) -> dict[str, Any]:
        debut = time.perf_counter()
        r = requests.post(f"{self.api}/explain", json={"alert_id": self.alert_id}, timeout=300)
        e = r.json()
        return {"http": r.status_code, "statut": e["statut"], "route": e["route"],
                "facteurs_shap": len(e["shap_top5"]), "requete_id": r.headers["X-Request-ID"],
                "duree_s": round(time.perf_counter() - debut, 2)}

    def attendre(self, service: str, type_: str, deja: int) -> float:
        """Secondes jusqu'à un nouvel événement de ce type dans /metrics."""
        debut = time.perf_counter()
        while time.perf_counter() - debut < DELAI_MAX_S:
            if self.compter(service, type_) > deja:
                return round(time.perf_counter() - debut, 1)
            time.sleep(0.5)
        raise TimeoutError(f"{type_} {service} non reçu en {DELAI_MAX_S} s")

    def compter(self, service: str, type_: str) -> int:
        evenements = requests.get(f"{self.api}/metrics", timeout=30).json()["evenements"]
        return sum(e["type"] == type_ and e["indicateur"] == f"service:{service}"
                   for e in evenements)

    def jouer(self, service: str, couper: Callable[[], Any], retablir: Callable[[], Any],
              observer: Callable[[], dict[str, Any]]) -> dict[str, Any]:
        print(f"== {service}", flush=True)
        bilan: dict[str, Any] = {"service": service, "avant": observer()}
        avant = {t: self.compter(service, t) for t in ("ALERTE", "RETOUR_NORMAL")}
        couper()
        try:
            bilan["alerte_apres_s"] = self.attendre(service, "ALERTE", avant["ALERTE"])
            sante = requests.get(f"{self.api}/health", timeout=10).json()
            bilan["pendant"] = observer() | {"raisons": sante["raisons"]}
        finally:
            retablir()
        bilan["retour_normal_apres_s"] = self.attendre(
            service, "RETOUR_NORMAL", avant["RETOUR_NORMAL"])
        bilan["apres"] = observer()
        print(json.dumps(bilan, ensure_ascii=False, indent=1), flush=True)
        return bilan


def docker(*args: str) -> None:
    subprocess.run(["docker", *args], check=True, capture_output=True)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--api", default="http://localhost:8000")
    p.add_argument("--ollama", help="conteneur Ollama à arrêter (sinon : panne simulée)")
    p.add_argument("--sortie")
    a = p.parse_args()
    i = Incident(a.api.rstrip("/"))

    def panne(composant: str, active: bool) -> None:
        requests.post(f"{i.api}/ops/panne", timeout=10,
                      json={"composant": composant, "active": active}).raise_for_status()

    def score() -> dict[str, Any]:
        s = i.scorer()
        return {k: s[k] for k in ("http", "mode", "version", "revue_manuelle", "enregistre",
                                  "requete_id")}

    if a.ollama:
        llm = (lambda: docker("stop", a.ollama), lambda: docker("start", a.ollama))
    else:
        llm = (lambda: panne("llm", True), lambda: panne("llm", False))
    etapes = [
        i.jouer("llm", *llm, i.expliquer),
        i.jouer("base", lambda: docker("compose", "stop", "postgres"),
                lambda: docker("compose", "start", "postgres"), score),
        i.jouer("detecteur", lambda: panne("detecteur", True), lambda: panne("detecteur", False),
                score),
    ]
    par_service = {e["service"]: e for e in etapes}
    controles = {
        "LLM coupé : réponse 200 avec top-5 SHAP brut":
            par_service["llm"]["pendant"]["statut"] == "degraded"
            and par_service["llm"]["pendant"]["facteurs_shap"] == 5,
        "LLM rétabli : explication à nouveau produite":
            par_service["llm"]["apres"]["statut"] != "degraded",
        "base coupée : le score continue, perte signalée":
            par_service["base"]["pendant"]["http"] == 200
            and not par_service["base"]["pendant"]["enregistre"],
        "base rétablie : enregistrement repris": par_service["base"]["apres"]["enregistre"],
        "détecteur coupé : règles de secours et revue manuelle":
            par_service["detecteur"]["pendant"]["mode"] == "degrade"
            and par_service["detecteur"]["pendant"]["revue_manuelle"],
        "détecteur rétabli : mode normal": par_service["detecteur"]["apres"]["mode"] == "normal",
    }
    bilan = {"statut": "mesuré", "llm_arrete_reellement": bool(a.ollama), "controles": controles,
             "etapes": etapes}
    for nom, ok in controles.items():
        print(f"[{'OK' if ok else 'ÉCHEC'}] {nom}")
    if a.sortie:
        Path(a.sortie).write_text(json.dumps(bilan, ensure_ascii=False, indent=2) + "\n",
                                  encoding="utf-8")
    return 0 if all(controles.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
