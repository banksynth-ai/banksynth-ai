"""Run the M1 quality gates on a synthetic fraud set and write a report (dossier, section 05).

Usage
-----
    python scripts/validate_synthetic.py --synth data/synthetic/tabddpm_seed0.parquet \
        --out docs/m1/rapport_gates.csv

Calibration is fixed by the dossier: months 0-5 vs month 6 of the real BAF file. Month 7 is
never read by a gate. Utility (recall gain) and equity (FPR ratio) need results from M2 and M3:
pass them with --utility-with/--utility-without and --equity-ratio, otherwise they are reported
as "non evalue", and the set cannot be accepted.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

from banksynth.config import load_config, resolve
from banksynth.data.load import load_baf
from banksynth.synthetic.gates import GateReport, calibration_split, evaluate, equity, utility


def _read(path: Path) -> pd.DataFrame:
    return pd.read_parquet(path) if path.suffix == ".parquet" else pd.read_csv(path)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--synth", required=True, type=Path, help="jeu synthetique (parquet ou csv)")
    parser.add_argument("--real", type=Path, help="BAF reel (defaut : data/raw/Base.csv de la config)")
    parser.add_argument("--out", type=Path, default=Path("docs/m1/rapport_gates.csv"))
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--utility-with", type=float, nargs="+", help="rappel a 5 % FPR, une valeur par graine, avec synthetique")
    parser.add_argument("--utility-without", type=float, nargs="+", help="idem, sans synthetique (meme graines)")
    parser.add_argument("--equity-ratio", type=float, help="ratio FPR par age de LightGBM")
    args = parser.parse_args(argv)

    cfg = load_config()
    real_path = args.real or resolve(cfg["data"]["raw_path"])
    real = load_baf(real_path)
    real_a, real_b = calibration_split(real, cfg["data"]["time_column"])
    synth = _read(args.synth)

    report: GateReport = evaluate(synth, real_a, real_b, seed=args.seed)
    if args.utility_with and args.utility_without:
        report.gates.append(utility(args.utility_with, args.utility_without))
    if args.equity_ratio is not None:
        report.gates.append(equity(args.equity_ratio))

    tableau = report.to_frame()
    if not (args.utility_with and args.utility_without):
        tableau.loc[len(tableau)] = ["utilite", None, "> ecart-type entre graines", None, "non evalue (M2)"]
    if args.equity_ratio is None:
        tableau.loc[len(tableau)] = ["equite", None, ">= 0.33", None, "non evalue (M3)"]
    accepted = report.accepted and args.utility_with is not None and args.equity_ratio is not None

    args.out.parent.mkdir(parents=True, exist_ok=True)
    tableau.to_csv(args.out, index=False)
    print(tableau.to_string(index=False))
    print(f"\nVerdict : {'ACCEPTE' if accepted else 'REJETE ou incomplet'}  ->  {args.out}")
    return 0 if accepted else 1


if __name__ == "__main__":
    sys.exit(main())
