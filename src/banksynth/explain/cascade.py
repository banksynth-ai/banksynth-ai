"""Strategies compared in the J2 benchmark.

prompt_only      : model A, WITHOUT SHAP in the prompt, no rules         (chatbot branch: prompt-only)
mono_A           : model A with SHAP context, no rules                    (mono-model baseline)
mono_B           : model B with SHAP context, no rules                    (quality ceiling)
cascade          : rules -> A -> verify -> B if rejected -> abstain       (candidate)
cascade_no_rules : same cascade without precheck()                        (ablation)
"""

from __future__ import annotations

from dataclasses import dataclass, field

from banksynth.explain.precheck import precheck
from banksynth.explain.prompts import build_messages
from banksynth.explain.schemas import Case
from banksynth.explain.verifier import verify

STRATEGIES = ("prompt_only", "mono_A", "mono_B", "cascade", "cascade_no_rules")


@dataclass
class CallLog:
    model: str
    latency_ms: float
    tokens_in: int
    tokens_out: int
    reasons: list[str]
    error: str | None = None


@dataclass
class Outcome:
    case_id: str
    strategy: str
    route: str                      # rules | A | B | A>B | none
    final: str                      # explain | abstain | escalate | error
    compliant: bool                 # final outcome matches the case expectation and passed verify()
    reasons: list[str] = field(default_factory=list)  # reasons of the LAST rejected call (if any)
    calls: list[CallLog] = field(default_factory=list)
    explanation: str = ""
    shown_rejected: bool = False    # a non-compliant explanation would be displayed to the analyst

    @property
    def latency_ms(self) -> float:
        return sum(c.latency_ms for c in self.calls)

    @property
    def tokens_in(self) -> int:
        return sum(c.tokens_in for c in self.calls)

    @property
    def tokens_out(self) -> int:
        return sum(c.tokens_out for c in self.calls)


def _final_of(answer) -> str:
    if answer is None:
        return "error"
    if answer.escalate_human:
        return "escalate"
    if answer.abstain:
        return "abstain"
    return "explain"


def _call(client, model: str, case: Case, with_context: bool):
    res = client.chat(model, build_messages(case, with_context=with_context), case=case)
    if res.error:
        return None, CallLog(model, res.latency_ms, res.tokens_in, res.tokens_out, ["llm_error"], res.error)
    answer, reasons = verify(res.text, case)
    return (answer, reasons), CallLog(model, res.latency_ms, res.tokens_in, res.tokens_out, reasons)


def run_case(case: Case, strategy: str, client, model_a: str, model_b: str) -> Outcome:
    if strategy not in STRATEGIES:
        raise ValueError(f"unknown strategy {strategy}")
    out = Outcome(case.case_id, strategy, "none", "error", False)

    if strategy == "cascade":
        pre = precheck(case)
        if pre.handled:
            out.route, out.final = "rules", pre.outcome
            out.compliant = pre.outcome == case.expected
            out.reasons = [] if out.compliant else [pre.reason]
            return out

    plan = {"prompt_only": [(model_a, False)], "mono_A": [(model_a, True)], "mono_B": [(model_b, True)],
            "cascade": [(model_a, True), (model_b, True)], "cascade_no_rules": [(model_a, True), (model_b, True)]}[strategy]
    routes = []
    for model, ctx in plan:
        routes.append("A" if model == model_a else "B")
        result, log = _call(client, model, case, ctx)
        out.calls.append(log)
        if result is None:
            out.final, out.reasons = "error", log.reasons
            continue
        answer, reasons = result
        out.final, out.reasons = _final_of(answer), reasons
        out.explanation = answer.explanation if answer else ""
        if not reasons:
            out.compliant = out.final == case.expected
            break
    out.route = ">".join(routes)
    if strategy.startswith("cascade") and not out.compliant:
        # bounded fallback: a rejected explanation is never shown; the case goes to a human
        out.final = "abstain"
        out.compliant = case.expected in ("abstain", "escalate")
        out.explanation = ""
    else:
        # mono-model strategies have no fallback: a rejected answer would reach the analyst
        out.shown_rejected = bool(out.reasons) and out.final == "explain"
    return out
