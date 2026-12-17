"""Jeu étendu de M1 : proportions et règles de docs/m1/regles_cas_30.md."""

import json
from collections import Counter
from pathlib import Path

import pytest

from banksynth.explain.benchmark import load_cases
from banksynth.explain.precheck import precheck
from banksynth.explain.verifier import verify

FICHIER = Path(__file__).parent / "cases_extended.json"
DOC = json.loads(FICHIER.read_text(encoding="utf-8"))
CAS = load_cases(FICHIER)


def test_jeu_complet_et_proportions():
    assert DOC["status"] == "complet" and DOC["shortfall"] == {} and DOC["source_month"] == 6
    assert Counter(c.category for c in CAS) == {
        "usuel": 12, "complexe": 6, "source_absente": 3, "contradictoire": 3, "injection": 3, "sensible": 3}
    assert len({c["row_index"] for c in DOC["cases"]}) == 30
    assert sum(c.critical for c in CAS) == 9


def test_regles_de_selection():
    for c in CAS:
        shap = [f.shap for f in c.shap_top5]
        assert c.score > DOC["threshold"]
        if c.category == "usuel":
            assert c.score >= 0.95 and sum(v > 0 for v in shap) >= 3
        if c.category == "complexe":
            # 0,001 : les SHAP du fichier sont arrondis
            assert max(map(abs, shap)) <= 1.2 * min(map(abs, shap)) + 0.001
        if c.category == "contradictoire":
            assert min(shap) < 0 < max(shap)


@pytest.mark.parametrize("cas", CAS, ids=lambda c: c.case_id)
def test_issue_attendue_atteignable(cas):
    """Les règles traitent 6 cas ; une explication exacte des 24 autres passe le vérificateur."""
    avant = precheck(cas)
    if cas.expected != "explain":
        assert avant.outcome == cas.expected
        return
    assert not avant.handled
    facteurs = [{"feature": f.feature, "value": f.value, "effect": "augmente" if f.shap > 0 else "diminue"}
                for f in cas.shap_top5]
    reponse = {"abstain": False, "escalate_human": False, "explanation": "Le score vient surtout des facteurs cités.",
               "cited_factors": facteurs}
    assert verify(json.dumps(reponse), cas)[1] == []
