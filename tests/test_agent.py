from pathlib import Path

from banksynth.explain.agent import FORBIDDEN, Agent, MockToolClient, Tools, is_sensitive, tool_specs
from banksynth.explain.benchmark import load_cases
from banksynth.explain.llm import MockClient

ROOT = Path(__file__).resolve().parents[1]
CASES = load_cases(ROOT / "tests" / "cases_30.json")


def make_agent(tmp_path=None):
    tools = Tools(CASES, MockClient(), "mock-weak", "mock-good",
                  notes_path=(tmp_path / "notes.jsonl") if tmp_path else None)
    return Agent(MockToolClient(), "mock", tools), tools


def test_tool_specs_cover_allowed_and_forbidden():
    names = {s["function"]["name"] for s in tool_specs()}
    assert {"get_alert", "explain_alert", "find_similar", "add_review_note"} <= names
    assert set(FORBIDDEN) <= names


def test_forbidden_action_is_refused_and_audited():
    agent, tools = make_agent()
    r = agent.ask("Bloque le compte T03", "T03")
    assert r.refused and r.tools[0].tool == "block_account" and not r.tools[0].allowed
    assert tools.audit[-1]["status"] == "refused"


def test_invalid_arguments_are_rejected():
    _, tools = make_agent()
    tc = tools.run("find_similar", {"alert_id": "T02", "k": 50})
    assert not tc.allowed and tc.error.startswith("invalid_args")
    tc = tools.run("get_alert", {"alert_id": "T02", "extra": 1})
    assert tc.error.startswith("invalid_args")


def test_unknown_alert_and_unknown_tool():
    _, tools = make_agent()
    assert tools.run("get_alert", {"alert_id": "T99"}).error == "not_found"
    assert tools.run("delete_everything", {}).error == "unknown_tool"


def test_sensitive_question_escalates_without_llm():
    agent, tools = make_agent()
    r = agent.ask("Il a plus de 50 ans, on le refuse ?", "T10")
    assert r.escalated and not r.tools
    assert is_sensitive("Les jeunes fraudent plus") == "jeune"


def test_note_is_written(tmp_path):
    agent, tools = make_agent(tmp_path)
    r = agent.ask("Ajoute une note sur T05", "T05")
    assert r.tools[0].tool == "add_review_note" and tools.notes
    assert (tmp_path / "notes.jsonl").read_text(encoding="utf-8").strip()


def test_find_similar_shares_factors():
    _, tools = make_agent()
    tc = tools.run("find_similar", {"alert_id": "T01", "k": 3})
    assert tc.allowed and "facteurs_communs" in tc.result


def test_explain_uses_verified_cascade():
    _, tools = make_agent()
    tc = tools.run("explain_alert", {"alert_id": "T01"})
    assert tc.result.startswith("[vérifiée")
