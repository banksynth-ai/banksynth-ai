"""Déploie une version de l'API et revient seul à la précédente si le smoke test échoue.

    docker build -t banksynth-api:v1.1 .
    python scripts/m3_deployer.py v1.1

Seul le conteneur `api` est remplacé : la base et ses données ne bougent pas. Codes de sortie :
0 = version en service, 1 = échec et retour à la version précédente, 2 = échec sans retour possible.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time

import requests
from m3_smoke import controler

IMAGE = "banksynth-api"


def compose(*args: str, version: str | None = None) -> subprocess.CompletedProcess[str]:
    env = os.environ | ({"BANKSYNTH_VERSION": version} if version else {})
    return subprocess.run(["docker", "compose", *args], env=env, capture_output=True, text=True,
                          encoding="utf-8")


def version_en_service() -> str | None:
    conteneur = compose("ps", "-q", "api").stdout.strip()
    if not conteneur:
        return None
    image = subprocess.run(["docker", "inspect", "-f", "{{.Config.Image}}", conteneur],
                           capture_output=True, text=True, encoding="utf-8").stdout.strip()
    return image.removeprefix(f"{IMAGE}:") if image.startswith(f"{IMAGE}:") else None


def installer(version: str, api: str) -> list[str]:
    """Démarre la version, puis la contrôle. Renvoie les problèmes."""
    r = compose("up", "-d", "--no-build", "--wait", "--wait-timeout", "120", "api", version=version)
    if r.returncode:
        return [f"le conteneur ne démarre pas : {r.stderr.strip().splitlines()[-1]}"]
    try:
        return controler(api)
    except requests.RequestException as e:
        return [f"API injoignable ({type(e).__name__})"]


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("version", help=f"étiquette d'une image {IMAGE} déjà construite")
    p.add_argument("--api", default="http://localhost:8000")
    a = p.parse_args()

    if subprocess.run(["docker", "image", "inspect", f"{IMAGE}:{a.version}"],
                      capture_output=True).returncode:
        print(f"Image {IMAGE}:{a.version} absente : construis-la d'abord.")
        return 2
    stable = version_en_service()
    print(f"Version en service : {stable or 'aucune'} ; candidate : {a.version}", flush=True)
    problemes = installer(a.version, a.api)
    if not problemes:
        print(f"{a.version} est en service.")
        return 0
    print(f"{a.version} refusée : {' ; '.join(problemes)}", flush=True)
    if stable is None or stable == a.version:
        print("Aucune version précédente vers laquelle revenir.")
        return 2
    debut = time.perf_counter()
    problemes = installer(stable, a.api)
    if problemes:
        print(f"ROLLBACK EN ÉCHEC vers {stable} : {' ; '.join(problemes)}")
        return 2
    print(f"Retour à {stable} réussi en {time.perf_counter() - debut:.1f} s.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
