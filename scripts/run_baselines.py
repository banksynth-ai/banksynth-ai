"""Run the baseline experiments (E1a, E1b, E2) on several seeds.

Usage
-----
    python scripts/run_baselines.py                    # real BAF data (configs/base.yaml)
    python scripts/run_baselines.py --fake             # fake data, to test the pipeline
    python scripts/run_baselines.py --models logreg hgb --seeds 0 1

Results are written to reports/runs/<date-time>/ (runs.csv, summary.csv, config.yaml).
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime

import yaml

from banksynth.config import load_config, resolve
from banksynth.data.fake import make_fake_baf
from banksynth.data.load import load_baf
from banksynth.data.split import temporal_split
from banksynth.experiments import format_summary, run_all


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--config", default="configs/base.yaml")
    parser.add_argument("--fake", action="store_true", help="use fake data (never report these results)")
    parser.add_argument("--models", nargs="+", help="override the models of the config")
    parser.add_argument("--experiments", nargs="+", help="override the experiments of the config")
    parser.add_argument("--seeds", nargs="+", type=int, help="override the seeds of the config")
    args = parser.parse_args(argv)

    cfg = load_config(args.config)
    if args.models:
        cfg["models"] = args.models
    if args.experiments:
        cfg["experiments"] = args.experiments
    if args.seeds:
        cfg["evaluation"]["seeds"] = args.seeds
    d = cfg["data"]

    if args.fake:
        print("WARNING: fake data. These numbers mean nothing and must never be reported.\n")
        df = make_fake_baf(n_rows=40_000)
    else:
        df = load_baf(resolve(d["raw_path"]))

    split = temporal_split(
        df, d["time_column"], d["train_months"], d["valid_months"], d["test_months"],
        target=d["target"], train_negative_fraction=d.get("train_negative_fraction"),
    )
    print(split.summary(d["target"]).to_string(index=False), "\n")

    runs, summary = run_all(split, cfg)

    tag = datetime.now().strftime("%Y%m%d-%H%M%S") + ("-fake" if args.fake else "")
    out = resolve(cfg["output_dir"]) / tag
    out.mkdir(parents=True, exist_ok=True)
    runs.to_csv(out / "runs.csv", index=False)
    summary.to_csv(out / "summary.csv", index=False)
    with open(out / "config.yaml", "w", encoding="utf-8") as f:
        yaml.safe_dump({**cfg, "fake_data": args.fake}, f, sort_keys=False)

    print("\n" + format_summary(summary).to_string(index=False))
    print(f"\nResults saved to {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
