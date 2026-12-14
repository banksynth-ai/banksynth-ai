"""Rejoue un mois BAF contre l'API, comme un flux de production.

Mesure la latence de /score vue du client et affiche ce que signale le monitoring.

    python scripts/m3_rejouer_flux.py --donnees chemin/Base.csv --mois 6 --n 1000
    python scripts/m3_rejouer_flux.py --factice --n 200
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import requests

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE / "src"))

from banksynth.config import resolve  # noqa: E402
from banksynth.data.fake import make_fake_baf  # noqa: E402
from banksynth.models.schema_baf import CATEGORIES, MOIS, VARIABLES  # noqa: E402

REELLES = {"income", "name_email_similarity", "days_since_request", "intended_balcon_amount",
           "velocity_6h", "velocity_24h", "velocity_4w", "proposed_credit_limit",
           "session_length_in_minutes"}


def vers_json(ligne: pd.Series) -> dict:
    def convertir(v: str):
        if v in CATEGORIES:
            return str(ligne[v])
        return float(ligne[v]) if v in REELLES else int(ligne[v])

    return {v: convertir(v) for v in VARIABLES}


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--api", default="http://localhost:8000")
    p.add_argument("--donnees")
    p.add_argument("--factice", action="store_true")
    p.add_argument("--mois", type=int, default=6)
    p.add_argument("--n", type=int, default=1000)
    p.add_argument("--sortie", help="fichier JSON où écrire la mesure")
    a = p.parse_args()

    df = (make_fake_baf(n_rows=a.n * 12, seed=9) if a.factice
          else pd.read_csv(a.donnees or resolve("data/raw/Base.csv")))
    df = df[df[MOIS] == a.mois]
    df = df.sample(n=min(a.n, len(df)), random_state=0)

    durees, alertes, degrades = [], 0, 0
    with requests.Session() as session:
        for i, ligne in df.iterrows():
            corps = {"application_id": f"BAF-{i}", "month": a.mois, "demande": vers_json(ligne)}
            debut = time.perf_counter()
            r = session.post(f"{a.api}/score", json=corps, timeout=30)
            durees.append((time.perf_counter() - debut) * 1000)
            r.raise_for_status()
            reponse = r.json()
            alertes += reponse["alerte"]
            degrades += reponse["mode"] == "degrade"
        metriques = session.get(f"{a.api}/metrics", timeout=30).json()

    bilan = {
        "statut": "factice" if a.factice else "mesuré", "mois": a.mois, "n": len(durees),
        "version": reponse["version"],
        "client_p50_ms": round(float(np.percentile(durees, 50)), 1),
        "client_p95_ms": round(float(np.percentile(durees, 95)), 1),
        "serveur": metriques["latences"].get("POST /score"),
        "taux_alertes": round(alertes / len(durees), 4), "scores_degrades": degrades,
        "alertes_monitoring": metriques["alertes_monitoring"],
    }
    texte = json.dumps(bilan, ensure_ascii=False, indent=2)
    print(texte)
    if a.sortie:
        Path(a.sortie).write_text(texte, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
