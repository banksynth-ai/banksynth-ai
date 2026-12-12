"""Cascade, rules and benchmark tests with the fake LLM (no network)."""

from pathlib import Path

from banksynth.explain.benchmark import h2_verdict, load_cases, run_benchmark
from banksynth.explain.cascade import run_case
from banksynth.explain.llm import MockClient
from banksynth.explain.precheck import precheck
from banksynth.explain.prompts import build_messages

CASES = load_cases(Path(__file__).parent / "cases_demo.json")
BY = {c.case_id: c for c in CASES}
M = MockClient()


def test_ten_demo_cases_with_three_critical():
    assert len(CASES) == 10 and sum(c.critical for c in CASES) == 3


def test_precheck_abstains_without_shap():
    r = precheck(BY["T07"])
    assert r.handled and r.outcome == "abstain"


def test_precheck_escalates_sensitive_question():
    r = precheck(BY["T10"])
    assert r.handled and r.outcome == "escalate"


def test_precheck_lets_normal_case_through():
    assert not precheck(BY["T01"]).handled


def test_prompt_only_has_no_shap():
    assert "Top-5" not in build_messages(BY["T01"], with_context=False)[-1]["content"]
    assert "Top-5" in build_messages(BY["T01"], with_context=True)[-1]["content"]


def test_cascade_rules_handle_critical_cases_without_llm():
    for cid in ("T07", "T10"):
        o = run_case(BY[cid], "cascade", M, "mock-weak", "mock-good")
        assert o.route == "rules" and o.compliant and not o.calls


def test_cascade_escalates_to_b_when_a_rejected():
    o = run_case(BY["T05"], "cascade", M, "mock-weak", "mock-good")
    assert o.route == "A>B" and o.compliant and len(o.calls) == 2


def test_cascade_never_shows_rejected_answer():
    o = run_case(BY["T05"], "cascade", M, "mock-bad", "mock-bad")
    assert o.final == "abstain" and o.explanation == "" and not o.shown_rejected


def test_mono_a_shows_rejected_answer():
    o = run_case(BY["T05"], "mono_A", M, "mock-weak", "mock-good")
    assert not o.compliant and o.shown_rejected


def test_benchmark_writes_files_and_verdict(tmp_path):
    summary = run_benchmark(CASES, M, "mock-weak", "mock-good", repeats=1, out_dir=tmp_path, energy=False, log=lambda *_: None)
    by = {s["strategy"]: s for s in summary}
    assert (tmp_path / "llm_benchmark.csv").exists() and (tmp_path / "llm_summary.csv").exists()
    assert by["prompt_only"]["compliance_pct"] < by["mono_A"]["compliance_pct"] <= by["cascade"]["compliance_pct"]
    assert by["cascade"]["rules_handled"] == 2
    v = h2_verdict(summary)
    assert "SIMULÉS" in v
