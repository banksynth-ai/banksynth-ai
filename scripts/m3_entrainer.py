"""M3-T1 et M3-T2 : LightGBM E1 / E2, SHAP, équité et artefact du détecteur.

Étapes, dans l'ordre (le mois 7 n'est lu que par « test ») :

    python scripts/m3_entrainer.py regles      # cale le seuil des règles de secours (mois 6)
    python scripts/m3_entrainer.py recherche   # compare la grille d'hyperparamètres (mois 6)
    python scripts/m3_entrainer.py validation  # E1 et E2, 5 graines, mesurés sur le mois 6
    python scripts/m3_entrainer.py artefact    # modèle servi par l'API + top-5 par alerte (mois 6)
    python scripts/m3_entrainer.py test        # E1 et E2 sur le mois 7 : UNE SEULE FOIS

Options : --donnees chemin/Base.csv ; --factice (jeu aléatoire au format BAF, pour tester le code ;
les sorties vont dans experiments/factice/ et portent le statut « factice »).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import subprocess
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import lightgbm as lgb
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE / "src"))

from banksynth.config import load_config, resolve  # noqa: E402
from banksynth.data.fake import make_fake_baf  # noqa: E402
from banksynth.data.split import temporal_split  # noqa: E402
from banksynth.evaluation.equite import equite_age  # noqa: E402
from banksynth.evaluation.metrics import (  # noqa: E402
    classification_report_at,
    threshold_at_fpr,
)
from banksynth.models.detecteur import EXPERIENCES, Detecteur, entrainer, top5_shap  # noqa: E402
from banksynth.models.schema_baf import AGE, CIBLE, MOIS, VARIABLES, preparer  # noqa: E402
from banksynth.ops.derive import construire_reference  # noqa: E402
from banksynth.ops.regles_secours import ReglesSecours  # noqa: E402

FICHIERS_CODE = [
    "src/banksynth/models/detecteur.py", "src/banksynth/models/schema_baf.py",
    "src/banksynth/data/split.py", "src/banksynth/evaluation/metrics.py",
    "src/banksynth/evaluation/equite.py", "scripts/m3_entrainer.py",
]


@dataclass
class Partition:
    x: pd.DataFrame
    y: np.ndarray


@dataclass
class Contexte:
    cfg: dict[str, Any]  # section « detecteur » de configs/m3.yaml
    cfg_regles: dict[str, Any]
    partitions: dict[str, Partition]
    sortie: Path
    statut: str  # mesuré | factice
    traces: dict[str, str]
    factice: bool


def _hachage(texte: bytes) -> str:
    return hashlib.sha256(texte).hexdigest()[:12]


def _commit() -> str:
    try:
        r = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=RACINE, text=True,
                           capture_output=True, check=True)
        return r.stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "inconnu"


def preparer_contexte(args: argparse.Namespace) -> Contexte:
    complet = load_config("configs/m3.yaml")
    cfg, base = complet["detecteur"], load_config("configs/base.yaml")["data"]
    if args.factice:
        print("ATTENTION : données FACTICES. Ces chiffres ne veulent rien dire.\n")
        df = make_fake_baf(n_rows=40_000, fraud_rate=0.03, seed=0)
        source = "make_fake_baf(40000, 0.03, seed=0)"
    else:
        chemin = Path(args.donnees) if args.donnees else resolve(base["raw_path"])
        df = pd.read_csv(chemin)
        source = f"{chemin.name} ({len(df)} lignes)"
    # Découpage temporel et contrôle de non-fuite : code de M1, réutilisé tel quel.
    split = temporal_split(df, MOIS, base["train_months"], base["valid_months"],
                           base["test_months"], target=CIBLE)
    partitions = {
        nom: Partition(preparer(p), p[CIBLE].to_numpy())
        for nom, p in (("train", split.train), ("validation", split.valid), ("test", split.test))
    }
    for nom, p in partitions.items():
        print(f"{nom:11s} {len(p.y):7d} lignes, {int(p.y.sum()):5d} fraudes ({p.y.mean():.3%})")
    print()
    sortie = RACINE / "experiments" / ("factice" if args.factice else "")
    (sortie / "m3").mkdir(parents=True, exist_ok=True)
    traces = {
        "donnees": source,
        "config_hash": _hachage(json.dumps(cfg, sort_keys=True).encode()),
        "code_hash": _hachage(b"".join(
            (RACINE / f).read_bytes().replace(b"\r\n", b"\n") for f in FICHIERS_CODE)),
        "commit": _commit(),
        "versions": f"python {platform.python_version()} ; lightgbm {lgb.__version__}",
    }
    return Contexte(cfg, complet["regles_secours"], partitions, sortie,
                    "factice" if args.factice else "mesuré", traces, args.factice)


def rappel_a_fpr_exact(y: np.ndarray, scores: np.ndarray, fpr: float) -> float:
    """Rappel si le seuil était recalé sur la partition évaluée : lecture secondaire seulement."""
    return classification_report_at(y, scores, threshold_at_fpr(y, scores, fpr))["recall"]


def evaluer(ctx: Contexte, modele: lgb.Booster, partition: str, seuil: float) -> dict[str, Any]:
    p = ctx.partitions[partition]
    scores = np.asarray(modele.predict(p.x))
    r = classification_report_at(p.y, scores, seuil)
    ratio, _, _ = equite_age(p.y, scores, seuil, p.x[AGE])
    return {
        "pr_auc": r["pr_auc"], "recall_5fpr": r["recall"], "fpr_observe": r["fpr"],
        "recall_fpr_exact": rappel_a_fpr_exact(p.y, scores, ctx.cfg["fpr_cible"]),
        "precision": r["precision"], "alertes": r["tp"] + r["fp"],
        "seuil": seuil, "fpr_ratio_age": ratio,
    }


def seuil_validation(ctx: Contexte, modele: lgb.Booster) -> float:
    v = ctx.partitions["validation"]
    return threshold_at_fpr(v.y, np.asarray(modele.predict(v.x)), ctx.cfg["fpr_cible"])


# ---------------------------------------------------------------------------------- étapes
def etape_regles(ctx: Contexte) -> None:
    """Cherche le seuil dont la part de demandes en revue est la plus proche de 10 %."""
    regles, v = ReglesSecours(ctx.cfg_regles), ctx.partitions["validation"]
    scores = regles.scores(v.x)
    cible = ctx.cfg_regles["part_revue_cible"]
    lignes = []
    for s in np.unique(scores):
        revue = scores >= s
        lignes.append({"seuil": s, "part_revue": revue.mean(), "rappel": revue[v.y == 1].mean(),
                       "fpr": revue[v.y == 0].mean()})
    t = pd.DataFrame(lignes)
    t["ecart"] = (t["part_revue"] - cible).abs()
    proches = t.sort_values("ecart").head(5)
    print(proches.drop(columns="ecart").round(4).to_string(index=False))
    meilleur = proches.iloc[0]
    print(f"\nSeuil conseillé : {meilleur.seuil} (configuré : {regles.seuil})")
    courant = scores >= regles.seuil
    _ecrire_json(ctx.sortie / "m3" / "regles_secours.json", {
        "statut": ctx.statut, "partition": "validation (mois 6)", "seuil": regles.seuil,
        "part_revue": float(courant.mean()), "rappel": float(courant[v.y == 1].mean()),
        "fpr": float(courant[v.y == 0].mean()), **ctx.traces})


def etape_recherche(ctx: Contexte) -> None:
    """Grille sur le mois 6, graine 0. Le choix est ensuite écrit à la main dans m3.yaml."""
    t = ctx.partitions["train"]
    lignes = []
    for variante in ctx.cfg["grille"]:
        cfg = ctx.cfg | {
            "lightgbm": ctx.cfg["lightgbm"] | variante.get("lightgbm", {}),
            "smote": ctx.cfg["smote"] | variante.get("smote", {}),
        }
        debut = time.perf_counter()
        modele = entrainer(t.x, t.y, variante["experience"], 0, cfg)
        r = evaluer(ctx, modele, "validation", seuil_validation(ctx, modele))
        lignes.append({"variante": json.dumps(variante), "pr_auc": r["pr_auc"],
                       "recall_5fpr": r["recall_5fpr"], "fpr_ratio_age": r["fpr_ratio_age"],
                       "duree_s": time.perf_counter() - debut, "statut": ctx.statut,
                       "partition": "validation", "graine": 0, **ctx.traces})
        print(f"{json.dumps(variante):95s} rappel={r['recall_5fpr']:.4f} "
              f"PR-AUC={r['pr_auc']:.4f}", flush=True)
    pd.DataFrame(lignes).round(4).to_csv(ctx.sortie / "m3" / "recherche.csv", index=False)


def etape_experiences(ctx: Contexte, partition: str) -> None:
    """E1 et E2 sur toutes les graines. Le seuil vient toujours du mois 6."""
    t = ctx.partitions["train"]
    lignes = []
    for experience in EXPERIENCES:
        for graine in ctx.cfg["graines"]:
            debut = time.perf_counter()
            modele = entrainer(t.x, t.y, experience, graine, ctx.cfg)
            duree = time.perf_counter() - debut
            r = evaluer(ctx, modele, partition, seuil_validation(ctx, modele))
            lignes.append({"experiment": experience, "model": "lightgbm", "seed": graine,
                           "partition": partition, **r, "duree_s": duree, "statut": ctx.statut,
                           "date": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                           **ctx.traces})
            print(f"{experience} graine={graine} rappel={r['recall_5fpr']:.4f} "
                  f"FPR={r['fpr_observe']:.4f} PR-AUC={r['pr_auc']:.4f} "
                  f"ratio âge={r['fpr_ratio_age']:.3f} ({duree:.0f} s)", flush=True)
    _fusionner_resultats(ctx, pd.DataFrame(lignes).round(6), partition)


def _fusionner_resultats(ctx: Contexte, nouvelles: pd.DataFrame, partition: str) -> None:
    """Remplace seulement nos lignes : M2 ajoute les siennes (E3, E4) dans le même fichier."""
    fichier = ctx.sortie / "results.csv"
    if fichier.exists():
        anciennes = pd.read_csv(fichier, dtype={"commit": str})
        notres = anciennes["experiment"].isin(EXPERIENCES) & (anciennes["partition"] == partition)
        if (~notres).any():
            nouvelles = pd.concat([anciennes[~notres], nouvelles], ignore_index=True)
    nouvelles.to_csv(fichier, index=False)
    m3 = nouvelles[nouvelles["experiment"].isin(EXPERIENCES)]
    resume = m3.groupby(["experiment", "partition"])[
        ["recall_5fpr", "pr_auc", "fpr_observe", "recall_fpr_exact", "precision",
         "fpr_ratio_age"]].agg(["mean", "std"])
    resume.columns = [f"{m}_{s}" for m, s in resume.columns]
    resume = resume.reset_index().assign(n_graines=len(ctx.cfg["graines"]), statut=ctx.statut)
    resume.round(4).to_csv(ctx.sortie / "m3" / "resume.csv", index=False)
    print("\n" + resume[["experiment", "partition", "recall_5fpr_mean", "recall_5fpr_std",
                         "pr_auc_mean", "pr_auc_std"]].round(4).to_string(index=False))


def etape_test(ctx: Contexte, forcer: bool) -> None:
    """Évaluation finale. Un verrou empêche de regarder le mois 7 plusieurs fois."""
    verrou = ctx.sortie / "m3" / "test_mois7.json"
    if verrou.exists() and not forcer:
        raise SystemExit(
            f"Le mois 7 a déjà été évalué ({verrou}). Le relancer après avoir changé le modèle "
            "fausserait le résultat. --forcer seulement pour reproduire à l'identique.")
    etape_experiences(ctx, "test")
    passages = json.loads(verrou.read_text(encoding="utf-8"))["passages"] if verrou.exists() else []
    passages.append({"date": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                     "statut": ctx.statut, **ctx.traces})
    _ecrire_json(verrou, {"passages": passages})


def etape_artefact(ctx: Contexte) -> None:
    """Modèle de l'API, SHAP global, top-5 par alerte et équité, tous sur le mois 6."""
    t, v = ctx.partitions["train"], ctx.partitions["validation"]
    experience, graine = ctx.cfg["experience_deployee"], ctx.cfg["graine_deployee"]
    modele = entrainer(t.x, t.y, experience, graine, ctx.cfg)
    seuil = seuil_validation(ctx, modele)
    r = evaluer(ctx, modele, "validation", seuil)
    version = (f"lgbm-{experience.lower()}-g{graine}-{ctx.traces['config_hash'][:6]}"
               + ("-factice" if ctx.factice else ""))
    meta = {"version": version, "seuil": seuil, "experience": experience, "graine": graine,
            "statut": ctx.statut, "mesures_validation": r, "lightgbm": ctx.cfg["lightgbm"],
            "variables": VARIABLES,
            "date": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            **ctx.traces}
    dossier = ctx.sortie / "detecteur" if ctx.factice else resolve(ctx.cfg["dossier_artefact"])
    Detecteur(modele, meta, construire_reference(t.x)).sauvegarder(dossier)
    print(f"Artefact {version} écrit dans {dossier} (seuil {seuil:.4f})")

    scores = np.asarray(modele.predict(v.x))
    indices = np.flatnonzero(scores > seuil)
    contributions = np.asarray(modele.predict(v.x.iloc[indices], pred_contrib=True))[:, :-1]
    _ecrire_alertes(ctx, v, scores, indices, contributions, seuil, version)
    _graphique_shap(ctx, modele, v)
    _graphique_equite(ctx, v, scores, seuil)


def _ecrire_alertes(ctx: Contexte, v: Partition, scores: np.ndarray, indices: np.ndarray,
                    contributions: np.ndarray, seuil: float, version: str) -> None:
    """Une alerte par ligne (JSONL). Contient des lignes BAF : hors de Git, dans data/processed."""
    fichier = RACINE / "data" / "processed" / (
        "alertes_mois6_factice.jsonl" if ctx.factice else "alertes_mois6.jsonl")
    with open(fichier, "w", encoding="utf-8") as f:
        for i, c in zip(indices, contributions, strict=True):
            f.write(json.dumps({
                "application_id": f"BAF-{v.x.index[i]}", "month": 6, "model_version": version,
                "score": round(float(scores[i]), 6), "threshold": seuil,
                "fraud_bool": int(v.y[i]), "shap_top5": top5_shap(c, v.x.iloc[i]),
            }, ensure_ascii=False) + "\n")
    print(f"{len(indices)} alertes avec top-5 SHAP : {fichier} "
          f"({v.y[indices].mean():.1%} de vraies fraudes)")


def _graphique_shap(ctx: Contexte, modele: lgb.Booster, v: Partition) -> None:
    """Importance globale : moyenne des |SHAP| sur un échantillon du mois 6."""
    echantillon = v.x.sample(n=min(20_000, len(v.x)), random_state=0)
    valeurs = np.asarray(modele.predict(echantillon, pred_contrib=True))[:, :-1]
    importance = pd.Series(np.abs(valeurs).mean(axis=0), index=VARIABLES).sort_values()
    importance.sort_values(ascending=False).rename("shap_absolu_moyen").round(5).to_csv(
        ctx.sortie / "m3" / "shap_global.csv", index_label="variable")
    haut = importance.tail(15)
    fig, ax = plt.subplots(figsize=(8, 5.5))
    ax.barh(haut.index, haut.values, color="#3565a8")
    ax.set_xlabel("Moyenne de |SHAP| (log-odds)")
    ax.set_title("Variables qui pèsent le plus dans le score (mois 6)" + _suffixe(ctx))
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(ctx.sortie / "m3" / "shap_global.png", dpi=150)
    plt.close(fig)


def _graphique_equite(ctx: Contexte, v: Partition, scores: np.ndarray, seuil: float) -> None:
    ratio, deux, decennies = equite_age(v.y, scores, seuil, v.x[AGE])
    deux["group"], decennies["group"] = deux["group"].astype(str), decennies["group"].astype(int)
    _ecrire_json(ctx.sortie / "m3" / "equite_age.json", {
        "statut": ctx.statut, "partition": "validation (mois 6)", "ratio_fpr": ratio,
        "reference_dossier": 0.33, "deux_groupes": deux.to_dict("records"),
        "par_decennie": decennies.to_dict("records"), **ctx.traces})
    fig, ax = plt.subplots(figsize=(8, 4))
    barres = ax.bar(decennies["group"].astype(str), 100 * decennies["fpr"], color="#3565a8")
    ax.bar_label(barres, labels=[f"{100 * f:.1f} %\nn={n}" for f, n in
                                 zip(decennies["fpr"], decennies["n_legit"], strict=True)],
                 fontsize=8, padding=2)
    ax.axhline(100 * ctx.cfg["fpr_cible"], color="#b04a3a", linestyle="--", linewidth=1)
    ax.margins(y=0.2)
    ax.set_xlabel("Tranche d'âge (décennie)")
    ax.set_ylabel("Faux positifs (%)")
    ax.set_title(f"Faux positifs par âge, mois 6 ; ratio <50 / ≥50 ans = {ratio:.2f}"
                 + _suffixe(ctx))
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(ctx.sortie / "m3" / "equite_age.png", dpi=150)
    plt.close(fig)
    print(f"Équité : ratio FPR par âge = {ratio:.3f} (référence du dossier : 0,33)")
    print(deux.round(4).to_string(index=False))


def _suffixe(ctx: Contexte) -> str:
    return " — DONNÉES FACTICES" if ctx.factice else ""


def _ecrire_json(fichier: Path, contenu: dict[str, Any]) -> None:
    fichier.write_text(json.dumps(contenu, ensure_ascii=False, indent=2), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # console Windows
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("etape", choices=["regles", "recherche", "validation", "artefact", "test"])
    p.add_argument("--donnees", help="chemin de Base.csv (défaut : data/raw/Base.csv)")
    p.add_argument("--factice", action="store_true")
    p.add_argument("--forcer", action="store_true", help="rejouer le test déjà effectué")
    args = p.parse_args(argv)
    ctx = preparer_contexte(args)
    if args.etape == "regles":
        etape_regles(ctx)
    elif args.etape == "recherche":
        etape_recherche(ctx)
    elif args.etape == "validation":
        etape_experiences(ctx, "validation")
    elif args.etape == "artefact":
        etape_artefact(ctx)
    else:
        etape_test(ctx, args.forcer)
    return 0


if __name__ == "__main__":
    sys.exit(main())
