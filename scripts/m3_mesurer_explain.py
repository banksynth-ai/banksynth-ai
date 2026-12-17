"""Mesure la latence des explications avec de vrais modèles Ollama.

    python scripts/m3_mesurer_explain.py --n 30 --sortie experiments/m3/explain_llm.json

1. POST /explain sur n alertes : chaîne complète (API, cascade de M4, base).
2. Modèles B candidats appelés seuls : la cascade ne les appelle que si A est rejeté.

Les demandes sont FACTICES (aucune ligne BAF), mais la part d'alertes avec 0, 1 ou plusieurs
facteurs qui réduisent le risque suit celle des 6 105 vraies alertes du mois 6.
Les latences sont mesurées ; les taux de rejet sont indicatifs, le banc d'essai de M4 fait foi.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
import requests

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE / "src"))
sys.path.insert(0, str(RACINE / "scripts"))

from m3_rejouer_flux import vers_json  # noqa: E402

from banksynth.data.fake import make_fake_baf  # noqa: E402
from banksynth.explain.cascade import run_case  # noqa: E402
from banksynth.explain.llm import OllamaClient  # noqa: E402
from banksynth.ops.cascade import construire_cas  # noqa: E402


def resume(durees_s: list[float]) -> dict[str, Any]:
    if not durees_s:
        return {"n": 0}
    return {"n": len(durees_s), "p50_s": round(float(np.percentile(durees_s, 50)), 1),
            "p95_s": round(float(np.percentile(durees_s, 95)), 1),
            "max_s": round(max(durees_s), 1)}


# Part des vraies alertes du mois 6 selon le nombre de facteurs négatifs du top-5 (mesuré) :
# 3 438, 2 508 et 159 sur 6 105. « 2 » veut dire « 2 ou plus ».
PARTS_NEGATIFS = {0: 0.563, 1: 0.411, 2: 0.026}


def creer_alertes(api: str, n: int) -> list[dict[str, Any]]:
    """Envoie des demandes factices jusqu'à obtenir n alertes, dans les proportions réelles."""
    reste = {k: round(p * n) for k, p in PARTS_NEGATIFS.items()}
    reste[0] += n - sum(reste.values())
    alertes: list[dict[str, Any]] = []
    for i, ligne in make_fake_baf(n_rows=200 * n, seed=11).iterrows():
        r = requests.post(f"{api}/score", timeout=30, json={
            "application_id": f"FACTICE-{i}", "month": 6, "demande": vers_json(ligne)})
        r.raise_for_status()
        alerte = r.json()
        if not alerte["alerte"]:
            continue
        negatifs = min(sum(f["shap"] < 0 for f in alerte["shap_top5"]), 2)
        if reste[negatifs] > 0:
            reste[negatifs] -= 1
            alertes.append(alerte)
            if len(alertes) == n:
                break
    # Ordre mélangé : les premiers cas servent aussi aux modèles testés seuls.
    return [alertes[i] for i in np.random.default_rng(0).permutation(len(alertes))]


def mesurer_api(api: str, alertes: list[dict[str, Any]]) -> tuple[dict[str, Any], list[Any]]:
    durees, appels, statuts, routes, cas = [], [], Counter(), Counter(), []
    for a in alertes:
        debut = time.perf_counter()
        r = requests.post(f"{api}/explain", json={"alert_id": a["alert_id"]}, timeout=600)
        durees.append(time.perf_counter() - debut)
        r.raise_for_status()
        e = r.json()
        statuts[e["statut"]] += 1
        routes[e["route"]] += 1
        appels += e["appels"]
        cas.append(construire_cas(a["alert_id"], a["score"], e["shap_top5"], None))
        print(f"  {durees[-1]:6.1f} s  route {e['route']:<5} {e['statut']:<9} {e['motif'] or ''}",
              flush=True)
    par_role = {
        role: resume([x["latence_ms"] / 1000 for x in appels if x["role"] == role])
        for role in ("A", "B")
    }
    par_a = [x for x in appels if x["role"] == "A"]
    return {
        "latence": resume(durees), "statuts": dict(statuts), "routes": dict(routes),
        "appels_par_alerte": round(len(appels) / max(len(alertes), 1), 2),
        "taux_rejet_a": round(sum(bool(x["motifs"]) for x in par_a) / max(len(par_a), 1), 3),
        "motifs": dict(Counter(m for x in appels for m in x["motifs"])),
        "latence_par_role": par_role,
    }, cas


def mesurer_seul(ollama: str, modele: str, cas: list[Any]) -> dict[str, Any]:
    client = OllamaClient(base_url=ollama, timeout=600)
    client.chat(modele, [{"role": "user", "content": "prêt ?"}])  # chargement hors mesure
    durees, sorties, erreurs, conformes = [], [], 0, 0
    for c in cas:
        issue = run_case(c, "mono_B", client, "-", modele)
        appel = issue.calls[0]
        erreurs += appel.error is not None
        conformes += issue.compliant
        if appel.error is None:
            durees.append(appel.latency_ms / 1000)
            sorties.append(appel.tokens_out)
        print(f"  {modele} {appel.latency_ms / 1000:6.1f} s  {appel.reasons}", flush=True)
    return resume(durees) | {
        "erreurs": erreurs, "conformes": conformes,
        "tokens_out_moyen": round(float(np.mean(sorties)), 0) if sorties else None,
    }


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--api", default="http://localhost:8000")
    p.add_argument("--ollama", default="http://localhost:11434")
    p.add_argument("--n", type=int, default=30)
    p.add_argument("--n-seul", type=int, default=10)
    p.add_argument("--seuls", nargs="*", default=["mistral:7b", "qwen2.5:7b"])
    p.add_argument("--machine", default=platform.platform(), help="description de la machine")
    p.add_argument("--sortie")
    a = p.parse_args()

    alertes = creer_alertes(a.api, a.n)
    if not alertes:
        print("Aucune alerte obtenue.")
        return 1
    print(f"{len(alertes)} alertes factices ; POST /explain :")
    bilan: dict[str, Any] = {
        "statut": "mesuré", "demandes": "factices", "machine": a.machine, "cpu": os.cpu_count(),
        "commit": os.environ.get("GITHUB_SHA", "")[:7] or None,
    }

    def ecrire() -> None:  # après chaque étape : une coupure ne perd pas tout
        if a.sortie:
            Path(a.sortie).write_text(
                json.dumps(bilan, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    bilan["explain"], cas = mesurer_api(a.api, alertes)
    ecrire()
    bilan["modeles_seuls"] = {}
    for modele in a.seuls:
        bilan["modeles_seuls"][modele] = mesurer_seul(a.ollama, modele, cas[:a.n_seul])
        ecrire()
    print(json.dumps(bilan, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
