"""Test final du déploiement : le serveur Ollama répond, et l'API sait l'utiliser.

    python scripts/m3_tester_vps.py --ollama http://localhost:11434
    python scripts/m3_tester_vps.py --ollama http://localhost:11434 --api http://localhost:8000

Code de sortie 0 si tout est bon, 1 sinon. Les latences affichées sont mesurées.
"""

from __future__ import annotations

import argparse
import sys
import time

import requests

MODELES = ["qwen2.5:1.5b", "mistral:7b", "qwen2.5:7b"]

# Demande volontairement risquée, construite à la main (ce n'est pas une ligne BAF).
DEMANDE = {
    "income": 0.9, "name_email_similarity": 0.05, "prev_address_months_count": -1,
    "current_address_months_count": 200, "customer_age": 50, "days_since_request": 0.02,
    "intended_balcon_amount": -1.0, "payment_type": "AC", "zip_count_4w": 1500,
    "velocity_6h": 5000.0, "velocity_24h": 4500.0, "velocity_4w": 4800.0,
    "bank_branch_count_8w": 10, "date_of_birth_distinct_emails_4w": 5, "employment_status": "CC",
    "credit_risk_score": 280, "email_is_free": 1, "housing_status": "BA", "phone_home_valid": 0,
    "phone_mobile_valid": 1, "bank_months_count": -1, "has_other_cards": 0,
    "proposed_credit_limit": 1500.0, "foreign_request": 0, "source": "INTERNET",
    "session_length_in_minutes": 8.0, "device_os": "windows", "keep_alive_session": 0,
    "device_distinct_emails_8w": 2, "device_fraud_count": 0,
}

echecs = 0


def verifier(nom: str, ok: bool, detail: str = "") -> bool:
    global echecs
    echecs += not ok
    print(f"[{'OK' if ok else 'ÉCHEC'}] {nom}" + (f" : {detail}" if detail else ""), flush=True)
    return ok


def tester_ollama(url: str, modeles: list[str]) -> None:
    try:
        presents = {m["name"] for m in requests.get(f"{url}/api/tags", timeout=10).json()["models"]}
    except requests.RequestException as e:
        verifier("Ollama joignable", False, f"{type(e).__name__} (tunnel SSH ouvert ?)")
        return
    verifier("Ollama joignable", True, url)
    for m in modeles:
        if not verifier(f"modèle {m} installé", m in presents, "" if m in presents
                        else f"ollama pull {m}"):
            continue
        debut = time.perf_counter()
        r = requests.post(f"{url}/api/chat", timeout=300, json={
            "model": m, "stream": False, "options": {"num_predict": 20},
            "messages": [{"role": "user", "content": "Réponds seulement : prêt"}]})
        verifier(f"modèle {m} répond", r.ok,
                 f"{time.perf_counter() - debut:.1f} s, chargement compris")


def tester_api(api: str) -> None:
    sante = requests.get(f"{api}/health", timeout=10).json()
    verifier("API en mode normal", not sante["mode_degrade"], " ; ".join(sante["raisons"]))
    score = requests.post(f"{api}/score", timeout=30, json={
        "application_id": "TEST-VPS", "month": 6, "demande": DEMANDE}).json()
    if not verifier("POST /score crée une alerte", score["alert_id"] is not None,
                    f"score {score['score']:.3f}, seuil {score['seuil']:.3f}"):
        return
    debut = time.perf_counter()
    e = requests.post(f"{api}/explain", json={"alert_id": score["alert_id"]}, timeout=300).json()
    duree = time.perf_counter() - debut
    verifier("cascade réelle, pas le bouchon", not e["simule"])
    verifier("POST /explain a appelé un modèle", bool(e["appels"]) and e["statut"] != "degraded",
             f"route {e['route']}, statut {e['statut']}, motif {e['motif']}, {duree:.1f} s")
    for a in e["appels"]:
        print(f"       {a['role']} {a['modele']} : {a['latence_ms'] / 1000:.1f} s, "
              f"{a['tokens_in']}+{a['tokens_out']} tokens, rejets {a['motifs'] or 'aucun'}")
    if e["explication"]:
        print(f"       « {e['explication']} »")


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--ollama", default="http://localhost:11434")
    p.add_argument("--api", help="teste aussi la chaîne complète à travers l'API")
    p.add_argument("--modeles", nargs="+", default=MODELES)
    a = p.parse_args()
    tester_ollama(a.ollama.rstrip("/"), a.modeles)
    if a.api:
        tester_api(a.api.rstrip("/"))
    print(f"\n{'Tout est bon.' if not echecs else f'{echecs} vérification(s) en échec.'}")
    return 1 if echecs else 0


if __name__ == "__main__":
    sys.exit(main())
