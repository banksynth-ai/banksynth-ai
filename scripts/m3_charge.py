"""Test de charge de /score, en boucle fermée : chaque client attend sa réponse.

    python scripts/m3_charge.py --paliers 4 16 --duree 60 --sortie charge.json

À lancer seulement contre ta propre machine (l'adresse doit être locale). Demandes FACTICES : les
latences sont mesurées, les taux d'alertes ne veulent rien dire.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import numpy as np
import requests

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE / "src"))
sys.path.insert(0, str(RACINE / "scripts"))

from m3_rejouer_flux import vers_json  # noqa: E402

from banksynth.data.fake import make_fake_baf  # noqa: E402

DEMANDES_PAR_HEURE = 148  # dossier, section 14 (hypothèse de volume)


def client(api: str, corps: list[dict], debut: int, fin: float) -> list[tuple[float, bool]]:
    mesures, i = [], debut
    with requests.Session() as s:
        while time.perf_counter() < fin:
            t = time.perf_counter()
            try:
                ok = s.post(f"{api}/score", json=corps[i % len(corps)], timeout=10).ok
            except requests.RequestException:
                ok = False
            mesures.append(((time.perf_counter() - t) * 1000, ok))
            i += 1
    return mesures


def ressources() -> dict[str, str]:
    """CPU et mémoire des conteneurs, pendant la charge."""
    r = subprocess.run(["docker", "stats", "--no-stream", "--format",
                        "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}"], capture_output=True, text=True)
    lignes = [ligne.split("|") for ligne in r.stdout.splitlines() if "banksynth" in ligne]
    return {nom: f"{cpu} CPU, {mem}" for nom, cpu, mem in lignes}


def palier(api: str, corps: list[dict], clients: int, duree: float) -> dict[str, Any]:
    fin = time.perf_counter() + duree
    with ThreadPoolExecutor(clients + 1) as pool:
        taches = [pool.submit(client, api, corps, 97 * k, fin) for k in range(clients)]
        time.sleep(duree / 2)
        usage = ressources()
        mesures = [m for t in taches for m in t.result()]
    ms = [m for m, _ in mesures]
    erreurs = sum(not ok for _, ok in mesures)
    return {
        "clients": clients, "duree_s": duree, "requetes": len(ms),
        "debit_req_s": round(len(ms) / duree, 1), "erreurs": erreurs,
        "taux_succes": round(1 - erreurs / max(len(ms), 1), 5),
        "p50_ms": round(float(np.percentile(ms, 50)), 1),
        "p95_ms": round(float(np.percentile(ms, 95)), 1),
        "p99_ms": round(float(np.percentile(ms, 99)), 1),
        "ressources_mi_parcours": usage,
    }


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--api", default="http://localhost:8000")
    p.add_argument("--paliers", type=int, nargs="+", default=[4, 16])
    p.add_argument("--duree", type=float, default=60)
    p.add_argument("--machine", default=platform.platform())
    p.add_argument("--sortie")
    a = p.parse_args()
    if urlparse(a.api).hostname not in {"localhost", "127.0.0.1"}:
        p.error("test de charge autorisé seulement sur une adresse locale")

    corps = [{"application_id": f"CHARGE-{i}", "month": 6, "demande": vers_json(ligne)}
             for i, ligne in make_fake_baf(n_rows=500, seed=21).iterrows()]
    palier(a.api, corps, 1, 5)  # mise en route, non comptée
    bilan: dict[str, Any] = {
        "statut": "mesuré", "demandes": "factices", "machine": a.machine, "cpu": os.cpu_count(),
        "client": "sur la même machine que l'API", "objectif_p95_ms": 500, "paliers": [],
    }
    for n in a.paliers:
        bilan["paliers"].append(palier(a.api, corps, n, a.duree))
        print(json.dumps(bilan["paliers"][-1], ensure_ascii=False), flush=True)
    debit = max(x["debit_req_s"] for x in bilan["paliers"])
    bilan["marge_sur_volume_moyen"] = {
        "statut": "calculé", "demandes_par_heure": DEMANDES_PAR_HEURE,
        "facteur": round(debit * 3600 / DEMANDES_PAR_HEURE),
    }
    if a.sortie:
        Path(a.sortie).write_text(json.dumps(bilan, ensure_ascii=False, indent=2) + "\n",
                                  encoding="utf-8")
    return 0 if all(x["erreurs"] == 0 for x in bilan["paliers"]) else 1


if __name__ == "__main__":
    sys.exit(main())
