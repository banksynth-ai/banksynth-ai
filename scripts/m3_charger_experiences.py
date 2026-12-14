"""Copie experiments/results.csv dans la table experiments (remplace nos lignes E1 et E2).

    BANKSYNTH_DATABASE_URL=postgresql+psycopg://... python scripts/m3_charger_experiences.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd
from sqlalchemy import delete

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE / "src"))

from banksynth.ops.config import Parametres  # noqa: E402
from banksynth.ops.db import creer_moteur, creer_tables, fabrique_sessions  # noqa: E402
from banksynth.ops.tables import Experiment  # noqa: E402


def charger(fichier: Path, url: str) -> int:
    df = pd.read_csv(fichier)
    df = df[df["experiment"].isin(["E1", "E2"])]
    if (df["statut"] != "mesuré").any():
        raise ValueError("Résultats factices : ils ne doivent pas entrer dans la base")
    moteur = creer_moteur(url)
    creer_tables(moteur)
    # La table du dossier n'a pas de colonne expérience ni partition : elles vont dans `model`.
    lignes = [
        Experiment(dataset_id=None, model=f"{r.model}/{r.experiment}/{r.partition}",
                   seed=int(r.seed), pr_auc=r.pr_auc, recall_5fpr=r.recall_5fpr,
                   fpr_ratio_age=r.fpr_ratio_age)
        for r in df.itertuples()
    ]
    with fabrique_sessions(moteur).begin() as session:
        session.execute(delete(Experiment).where(Experiment.dataset_id.is_(None)))
        session.add_all(lignes)
    moteur.dispose()
    return len(lignes)


if __name__ == "__main__":
    url = Parametres.depuis_environnement().base_url
    n = charger(RACINE / "experiments" / "results.csv", url)
    print(f"{n} lignes copiées dans experiments ({url.split('@')[-1]})")
