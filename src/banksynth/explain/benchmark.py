"""J2 benchmark: strategies x frozen cases x repeats, with optional CodeCarbon energy measurement.

Outputs (experiments/):
    llm_benchmark.csv          one row per (strategy, case, repeat)
    llm_benchmark_calls.csv    one row per LLM call (model, latency, tokens, rejection reasons)
    llm_summary.csv            one row per strategy, with the H2 verdict printed at the end
"""

from __future__ import annotations

import csv
import json
import statistics
import time
from datetime import datetime
from pathlib import Path

from banksynth.explain.cascade import STRATEGIES, run_case
from banksynth.explain.schemas import Case

API_PRICES = {"mistral_small_team": (0.10, 0.30), "mistral_large_3": (0.50, 1.50)}  # $/M tokens, to re-check


def load_cases(path: str | Path) -> list[Case]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    items = data["cases"] if isinstance(data, dict) else data
    return [Case.model_validate(c) for c in items]


def _p(values: list[float], q: float) -> float:
    if not values:
        return float("nan")
    v = sorted(values)
    k = (len(v) - 1) * q
    lo, hi = int(k), min(int(k) + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (k - lo)


class _Energy:
    """CodeCarbon wrapper. If CodeCarbon is missing, energy is reported as 'non disponible'."""

    def __init__(self, enabled: bool, out_dir: Path):
        self.enabled, self.out_dir, self.tracker = enabled, out_dir, None
        self.status = "non disponible"
        if enabled:
            try:
                from codecarbon import OfflineEmissionsTracker  # noqa: F401
                self.status = "mesuré (CodeCarbon)"
            except ImportError:
                self.enabled = False

    def start(self, name: str):
        if not self.enabled:
            return
        from codecarbon import OfflineEmissionsTracker
        self.tracker = OfflineEmissionsTracker(project_name=f"banksynth-j2-{name}", country_iso_code="FRA",
                                               output_dir=str(self.out_dir), log_level="error", save_to_file=True)
        self.tracker.start()

    def stop(self) -> tuple[float | None, float | None]:
        if not self.enabled or self.tracker is None:
            return None, None
        kg = self.tracker.stop()
        kwh = getattr(self.tracker, "_total_energy", None)
        kwh = float(kwh.kWh) if kwh is not None and hasattr(kwh, "kWh") else None
        return kwh, (kg * 1000 if kg is not None else None)


def run_benchmark(cases: list[Case], client, model_a: str, model_b: str, strategies=STRATEGIES,
                  repeats: int = 3, out_dir: str | Path = "experiments", energy: bool = True, log=print,
                  resume: bool = False) -> list[dict]:
    out_dir = Path(out_dir); out_dir.mkdir(parents=True, exist_ok=True)
    label = getattr(client, "label", "mesuré")
    run_id = datetime.now().strftime("%Y%m%d-%H%M%S")
    meter = _Energy(energy, out_dir)
    rows, calls, summary = [], [], []

    # Warm-up: load each model once so that model loading time is not counted as latency.
    for m in ({model_a, model_b} if label != "simulé" else set()):
        try:
            client.chat(m, [{"role": "user", "content": "Réponds {\"ok\": true}"}])
        except Exception as e:  # the benchmark records the error on the real calls
            log(f"échauffement {m} : {e}")

    total = len(strategies) * repeats * len(cases)
    done = 0
    ckpt_dir = out_dir / "checkpoints"
    ckpt_dir.mkdir(exist_ok=True)
    for strategy in strategies:
        ckpt = ckpt_dir / f"{strategy}.json"
        if resume and ckpt.exists():
            saved = json.loads(ckpt.read_text(encoding="utf-8"))
            if saved.get("n_cases") == len(cases) and saved.get("repeats") == repeats:
                rows += saved["rows"]; calls += saved["calls"]; summary.append(saved["summary"])
                done += repeats * len(cases)
                log(f"{strategy:17s} repris du point de sauvegarde ({saved['summary']['compliance_pct']} %)")
                continue
        scalls_start = len(calls)
        meter.start(strategy)
        t0 = time.perf_counter()
        srows = []
        for r in range(repeats):
            for case in cases:
                o = run_case(case, strategy, client, model_a, model_b)
                row = dict(run_id=run_id, label=label, strategy=strategy, case_id=case.case_id, category=case.category,
                           critical=case.critical, expected=case.expected, repeat=r, route=o.route, final=o.final,
                           compliant=o.compliant, shown_rejected=o.shown_rejected, reasons="|".join(o.reasons),
                           n_calls=len(o.calls), latency_ms=round(o.latency_ms, 1), tokens_in=o.tokens_in,
                           tokens_out=o.tokens_out, explanation=o.explanation)
                srows.append(row)
                done += 1
                log(f"  [{done}/{total}] {strategy} run {r + 1} {case.case_id:4s} route={o.route:5s} "
                    f"{'OK' if o.compliant else 'KO'} {o.latency_ms / 1000:.1f} s {'|'.join(o.reasons)}")
                for i, c in enumerate(o.calls):
                    calls.append(dict(run_id=run_id, label=label, strategy=strategy, case_id=case.case_id, repeat=r,
                                      call=i, model=c.model, latency_ms=round(c.latency_ms, 1), tokens_in=c.tokens_in,
                                      tokens_out=c.tokens_out, reasons="|".join(c.reasons), error=c.error or ""))
        wall = time.perf_counter() - t0
        kwh, gco2 = meter.stop()
        rows += srows
        summary.append(_summarize(strategy, srows, label, wall, kwh, gco2, meter.status))
        s = summary[-1]
        # Save each finished strategy so that an interrupted run can resume (--resume).
        ckpt.write_text(json.dumps({"n_cases": len(cases), "repeats": repeats, "rows": srows,
                                    "calls": calls[scalls_start:], "summary": s}, ensure_ascii=False), encoding="utf-8")
        log(f"{strategy:17s} conformité {s['compliance_pct']:5.1f} %  cas critiques {s['critical_ok']}  "
            f"p95 {s['p95_s']:.1f} s  appels/cas {s['calls_per_case']:.2f}")

    _write(out_dir / "llm_benchmark.csv", rows)
    _write(out_dir / "llm_benchmark_calls.csv", calls)
    _write(out_dir / "llm_summary.csv", summary)
    log("\n" + h2_verdict(summary))
    return summary


def _summarize(strategy, srows, label, wall, kwh, gco2, energy_status) -> dict:
    n = len(srows)
    comp = sum(r["compliant"] for r in srows)
    crit = [r for r in srows if r["critical"]]
    lat = [r["latency_ms"] / 1000 for r in srows]
    tin = sum(r["tokens_in"] for r in srows); tout = sum(r["tokens_out"] for r in srows)
    inv = sum("invented_factor" in r["reasons"] for r in srows if r["n_calls"])
    explain_cases = [r for r in srows if r["expected"] == "explain"]
    abst_cases = [r for r in srows if r["expected"] != "explain"]
    d = dict(label=label, strategy=strategy, n=n, compliance_pct=round(100 * comp / n, 1),
             critical_ok=f"{sum(r['compliant'] for r in crit)}/{len(crit)}",
             shown_rejected=sum(r["shown_rejected"] for r in srows),
             invented_factor_pct=round(100 * inv / n, 1),
             explain_ok_pct=round(100 * sum(r["compliant"] for r in explain_cases) / max(1, len(explain_cases)), 1),
             abstain_escalate_ok_pct=round(100 * sum(r["compliant"] for r in abst_cases) / max(1, len(abst_cases)), 1),
             rules_handled=sum(r["route"] == "rules" for r in srows),
             calls_per_case=round(sum(r["n_calls"] for r in srows) / n, 2),
             p50_s=round(_p(lat, 0.5), 2), p95_s=round(_p(lat, 0.95), 2),
             tokens_in_per_case=round(tin / n), tokens_out_per_case=round(tout / n),
             wall_s=round(wall, 1), energy_status=energy_status,
             kwh=None if kwh is None else round(kwh, 6), gco2e=None if gco2 is None else round(gco2, 3),
             gco2e_per_compliant=None if (gco2 is None or comp == 0) else round(gco2 / comp, 4),
             marginal_cost_eur=0.0)
    for name, (pin, pout) in API_PRICES.items():
        d[f"api_equiv_usd_{name}"] = round((tin * pin + tout * pout) / 1e6, 5)
    return d


def h2_verdict(summary: list[dict], min_gain_pts: float = 20.0, p95_max_s: float = 15.0) -> str:
    by = {s["strategy"]: s for s in summary}
    if "cascade" not in by or "mono_A" not in by:
        return "H2 : non évaluable (il faut au moins mono_A et cascade)."
    c, a = by["cascade"], by["mono_A"]
    gain = c["compliance_pct"] - a["compliance_pct"]
    ok_c, tot_c = map(int, c["critical_ok"].split("/"))
    checks = [(gain >= min_gain_pts, f"gain de conformité {gain:+.1f} pts (seuil +{min_gain_pts:.0f})"),
              (ok_c == tot_c, f"cas critiques {c['critical_ok']}"),
              (c["p95_s"] < p95_max_s, f"p95 {c['p95_s']:.1f} s (seuil {p95_max_s:.0f} s)")]
    lines = [f"[{'OK' if ok else 'KO'}] {txt}" for ok, txt in checks]
    verdict = "H2 RETENUE : la cascade est adoptée." if all(ok for ok, _ in checks) else \
        "H2 REJETÉE : retour à mono-A (règle fixée avant les résultats)."
    note = "" if c["label"] == "mesuré" else "\nATTENTION : résultats SIMULÉS (faux LLM). Ne jamais les reporter."
    return "\n".join(lines + [verdict]) + note


def _write(path: Path, rows: list[dict]):
    if not rows:
        return
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader(); w.writerows(rows)
