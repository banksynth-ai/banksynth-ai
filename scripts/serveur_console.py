"""Sert la console React compilée (frontend/dist) et relaie /api/* vers l'API FastAPI.

Même rôle que nginx dans docker compose, sans rien installer : bibliothèque standard seulement.
    python scripts/serveur_console.py --port 8080 --dist frontend/dist-api
"""

from __future__ import annotations

import argparse
import http.server
import urllib.error
import urllib.request
from functools import partial
from pathlib import Path

DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist-api"
SAUTES = {
    "connection",
    "keep-alive",
    "transfer-encoding",
    "content-encoding",
    "content-length",
    "server",
    "date",
}


class Console(http.server.SimpleHTTPRequestHandler):
    api = "http://127.0.0.1:8000"

    def _relayer(self) -> None:
        longueur = int(self.headers.get("Content-Length") or 0)
        corps = self.rfile.read(longueur) if longueur else None
        entetes = {
            k: v
            for k, v in self.headers.items()
            if k.lower() in {"content-type", "authorization", "accept"}
        }
        requete = urllib.request.Request(
            self.api + self.path[len("/api") :], data=corps, headers=entetes, method=self.command
        )
        try:
            with urllib.request.urlopen(requete, timeout=180) as r:
                statut, sortie, h = r.status, r.read(), r.headers
        except urllib.error.HTTPError as e:
            statut, sortie, h = e.code, e.read(), e.headers
        except OSError:
            statut, sortie, h = (
                502,
                b'{"detail":"API injoignable"}',
                {"Content-Type": "application/json"},
            )
        self.send_response(statut)
        for k, v in h.items():
            if k.lower() not in SAUTES:
                self.send_header(k, v)
        self.send_header("Content-Length", str(len(sortie)))
        self.end_headers()
        self.wfile.write(sortie)

    def do_GET(self) -> None:  # noqa: N802 (nom imposé par http.server)
        if self.path.startswith("/api/"):
            return self._relayer()
        return super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        self._relayer()

    do_PATCH = do_PUT = do_DELETE = do_POST

    def end_headers(self) -> None:
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        if "/api/" in (args[0] if args else ""):
            return  # les appels d'API sont déjà journalisés par uvicorn
        super().log_message(format, *args)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8080)
    p.add_argument("--api", default="http://127.0.0.1:8000")
    p.add_argument("--dist", type=Path, default=DIST, help="dossier de la console compilée")
    a = p.parse_args()
    dossier = a.dist.resolve()
    if not (dossier / "index.html").exists():
        raise SystemExit(f"{dossier} absent : lancez « npm run build » dans frontend/")
    Console.api = a.api.rstrip("/")
    serveur = http.server.ThreadingHTTPServer(
        ("127.0.0.1", a.port), partial(Console, directory=str(dossier))
    )
    print(f"Console sur http://localhost:{a.port}  (API : {Console.api})")
    serveur.serve_forever()


if __name__ == "__main__":
    main()
