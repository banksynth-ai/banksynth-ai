"""Run the J2 benchmark.

Real run (Ollama must be running, models pulled):
    python scripts/run_llm_benchmark.py --cases tests/cases.json

Dry run with a fake LLM (to check the pipeline, results are NOT measurements):
    python scripts/run_llm_benchmark.py --mock

Options: --strategies mono_A cascade   --repeats 1   --no-energy   --config configs/explain.yaml
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from banksynth.explain.benchmark import load_cases, run_benchmark  # noqa: E402
from banksynth.explain.cascade import STRATEGIES  # noqa: E402
from banksynth.explain.llm import MockClient, OllamaClient  # noqa: E402


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--config", default=str(ROOT / "configs" / "explain.yaml"))
    p.add_argument("--cases")
    p.add_argument("--strategies", nargs="+", choices=STRATEGIES)
    p.add_argument("--repeats", type=int)
    p.add_argument("--out", default=None)
    p.add_argument("--mock", action="store_true", help="fake LLM, for pipeline checks only")
    p.add_argument("--no-energy", action="store_true")
    p.add_argument("--resume", action="store_true", help="reuse strategies already finished (experiments/checkpoints)")
    a = p.parse_args(argv)

    cfg = yaml.safe_load(open(a.config, encoding="utf-8"))
    cases = load_cases(a.cases or ROOT / cfg["cases"])
    strategies = a.strategies or cfg["strategies"]
    repeats = a.repeats or cfg["repeats"]
    out = a.out or str(ROOT / cfg["output_dir"])

    if a.mock:
        client, model_a, model_b = MockClient(), "mock-weak", "mock-good"
        out = str(Path(out) / "mock")
        print("MODE SIMULÉ (faux LLM) : vérifie le pipeline, ne produit AUCUNE mesure.\n")
    else:
        o = cfg["ollama"]
        client = OllamaClient(o["base_url"], o["timeout_s"], o["temperature"], o["seed"], o.get("max_tokens", 512))
        model_a, model_b = cfg["models"]["A"], cfg["models"]["B"]
        try:
            have = client.available_models()
        except Exception as e:
            print(f"Ollama ne répond pas sur {o['base_url']} : {e}\nLance l'application Ollama puis réessaie.")
            return 1
        missing = [m for m in (model_a, model_b) if not any(h == m or h.startswith(m + ":") for h in have)]
        if missing:
            print("Modèles manquants : " + ", ".join(missing) + "\nInstalle-les avec : " +
                  " ; ".join(f"ollama pull {m}" for m in missing))
            return 1

    print(f"{len(cases)} cas × {repeats} passage(s) × {len(strategies)} stratégie(s) — A = {model_a}, B = {model_b}\n")
    run_benchmark(cases, client, model_a, model_b, strategies, repeats, out, energy=not a.no_energy, resume=a.resume)
    print(f"\nRésultats : {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
