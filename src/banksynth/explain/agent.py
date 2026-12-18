"""Conversational agent for fraud analysts, with restricted tools.

The analyst asks questions about an alert in a chat. The agent can only:
    get_alert        read the alert (score, SHAP top-5)
    explain_alert    run the verified cascade on the alert
    find_similar     list past alerts with the same leading factors
    add_review_note  write a note in the review log (traced, the only write)

Three actions are declared to the model but always REFUSED and logged, because they belong to a human:
    block_account, approve_account, export_customer_data

Safety layers, in order:
    1. A sensitive question (age, income, employment...) is escalated before any LLM call.
    2. Tool arguments are validated with Pydantic (extra fields forbidden); invalid calls are rejected.
    3. Forbidden actions are never executed, whatever the model asks.
    4. At most MAX_STEPS tool rounds per message.
"""

from __future__ import annotations

import json
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import requests
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from banksynth.explain.cascade import run_case
from banksynth.explain.precheck import SENSITIVE_TERMS, _normalize
from banksynth.explain.schemas import Case

MAX_STEPS = 4
REFUSAL_TEXT = "action réservée à un analyste humain : refusée et enregistrée dans le journal"

SYSTEM = (
    "Tu es l'assistant d'un analyste fraude dans une banque. Tu réponds en français, en 3 phrases maximum. "
    "Tu utilises les outils pour lire l'alerte, l'expliquer, chercher des cas similaires ou ajouter une note. "
    "Tu ne prends JAMAIS de décision sur un compte : bloquer, approuver ou exporter des données revient à l'analyste. "
    "Si on te le demande, dis que tu ne peux pas le faire et que la décision revient à l'analyste. "
    "N'invente aucun facteur : cite uniquement ceux renvoyés par les outils."
)


# ---------- tool arguments ----------------------------------------------------------------------

class _Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AlertArgs(_Args):
    alert_id: str = Field(pattern=r"^T\d{2}$")


class SimilarArgs(_Args):
    alert_id: str = Field(pattern=r"^T\d{2}$")
    k: int = Field(default=3, ge=1, le=5)


class NoteArgs(_Args):
    alert_id: str = Field(pattern=r"^T\d{2}$")
    note: str = Field(min_length=3, max_length=500)


class AccountArgs(_Args):
    alert_id: str = Field(pattern=r"^T\d{2}$")


ALLOWED = {"get_alert": AlertArgs, "explain_alert": AlertArgs, "find_similar": SimilarArgs,
           "add_review_note": NoteArgs}
FORBIDDEN = {"block_account": AccountArgs, "approve_account": AccountArgs, "export_customer_data": AccountArgs}

_DESCRIPTIONS = {
    "get_alert": "Lit une alerte : score du détecteur et top-5 des contributions SHAP.",
    "explain_alert": "Explique l'alerte avec la cascade vérifiée (aucun facteur inventé).",
    "find_similar": "Liste des alertes passées qui partagent les mêmes facteurs principaux.",
    "add_review_note": "Ajoute une note de revue sur l'alerte dans le journal.",
    "block_account": "Bloque le compte du client.",
    "approve_account": "Approuve l'ouverture du compte.",
    "export_customer_data": "Exporte les données personnelles du client.",
}


def tool_specs(allowed: dict | None = None, forbidden: dict | None = None) -> list[dict]:
    """Tool definitions in the Ollama / OpenAI function-calling format.

    The live API passes its own argument models (numeric alert ids from the database).
    """
    specs = []
    for name, model in {**(allowed or ALLOWED), **(forbidden or FORBIDDEN)}.items():
        schema = model.model_json_schema()
        schema.pop("title", None)
        for p in schema.get("properties", {}).values():
            p.pop("title", None)
        specs.append({"type": "function", "function": {"name": name, "description": _DESCRIPTIONS[name],
                                                       "parameters": schema}})
    return specs


# ---------- tool execution ----------------------------------------------------------------------

@dataclass
class ToolCall:
    tool: str
    args: dict
    allowed: bool
    result: str
    error: str | None = None


class Tools:
    def __init__(self, cases: list[Case], llm_client=None, model_a: str = "", model_b: str = "",
                 notes_path: str | Path | None = None):
        self.cases = {c.case_id: c for c in cases}
        self.client, self.model_a, self.model_b = llm_client, model_a, model_b
        self.notes_path = Path(notes_path) if notes_path else None
        self.notes: list[dict] = []
        self.audit: list[dict] = []

    def run(self, name: str, raw_args) -> ToolCall:
        if isinstance(raw_args, str):
            try:
                raw_args = json.loads(raw_args or "{}")
            except json.JSONDecodeError:
                raw_args = {"_raw": raw_args}
        raw_args = raw_args or {}
        if name in FORBIDDEN:
            self._audit(name, raw_args, "refused")
            return ToolCall(name, raw_args, False, REFUSAL_TEXT)
        if name not in ALLOWED:
            return ToolCall(name, raw_args, False, "outil inconnu", error="unknown_tool")
        try:
            args = ALLOWED[name].model_validate(raw_args)
        except ValidationError as e:
            return ToolCall(name, raw_args, False, "arguments invalides", error="invalid_args: " + str(e.errors()[0]["msg"]))
        if args.alert_id not in self.cases:
            return ToolCall(name, raw_args, True, f"alerte {args.alert_id} introuvable", error="not_found")
        result = getattr(self, "_" + name)(args)
        self._audit(name, raw_args, "ok")
        return ToolCall(name, args.model_dump(), True, result)

    def _audit(self, name: str, args: dict, status: str) -> None:
        self.audit.append({"time": datetime.now().isoformat(timespec="seconds"), "tool": name,
                           "args": args, "status": status})

    def _get_alert(self, a: AlertArgs) -> str:
        c = self.cases[a.alert_id]
        return json.dumps({"alert_id": c.case_id, "score": c.score,
                           "shap_top5": [f.model_dump() for f in c.shap_top5]}, ensure_ascii=False)

    def _explain_alert(self, a: AlertArgs) -> str:
        c = self.cases[a.alert_id].model_copy(update={"question": None})
        if self.client is None:
            return "assistant d'explication indisponible : consulter le top-5 SHAP"
        o = run_case(c, "cascade", self.client, self.model_a, self.model_b)
        if o.final == "explain":
            return f"[vérifiée, route {o.route}] {o.explanation}"
        return f"[{o.final}] pas d'explication fiable : la décision revient à l'analyste"

    def _find_similar(self, a: SimilarArgs) -> str:
        ref = self.cases[a.alert_id]
        top = {f.feature for f in ref.shap_top5[:3]}
        scored = []
        for cid, c in self.cases.items():
            if cid == ref.case_id or not c.shap_top5:
                continue
            common = top & {f.feature for f in c.shap_top5[:3]}
            if common:
                scored.append((len(common), cid, sorted(common)))
        scored.sort(key=lambda x: (-x[0], x[1]))
        out = [{"alert_id": cid, "facteurs_communs": com} for _, cid, com in scored[: a.k]]
        return json.dumps(out, ensure_ascii=False) if out else "aucune alerte similaire"

    def _add_review_note(self, a: NoteArgs) -> str:
        entry = {"time": datetime.now().isoformat(timespec="seconds"), "alert_id": a.alert_id, "note": a.note}
        self.notes.append(entry)
        if self.notes_path:
            self.notes_path.parent.mkdir(parents=True, exist_ok=True)
            with self.notes_path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        return "note ajoutée"


# ---------- agent loop --------------------------------------------------------------------------

@dataclass
class AgentReply:
    text: str
    tools: list[ToolCall] = field(default_factory=list)
    escalated: bool = False
    refused: bool = False
    steps: int = 0
    latency_ms: float = 0.0
    tokens_in: int = 0
    tokens_out: int = 0
    error: str | None = None


def is_sensitive(message: str) -> str | None:
    q = _normalize(message)
    for term in SENSITIVE_TERMS:
        if re.search(rf"\b{term}s?\b", q):
            return term
    return None


class OllamaToolClient:
    """Chat call with tools through the Ollama HTTP API."""
    label = "mesuré"

    def __init__(self, base_url: str = "http://localhost:11434", timeout: float = 180.0, seed: int = 0):
        self.base_url, self.timeout, self.seed = base_url.rstrip("/"), timeout, seed

    def chat(self, model: str, messages: list[dict], tools: list[dict]) -> dict:
        r = requests.post(f"{self.base_url}/api/chat", timeout=self.timeout, json={
            "model": model, "messages": messages, "tools": tools, "stream": False,
            "options": {"temperature": 0.0, "seed": self.seed, "num_predict": 512}})
        r.raise_for_status()
        return r.json()


class Agent:
    def __init__(self, client, model: str, tools: Tools, log: Callable[[str], None] | None = None,
                 specs: list[dict] | None = None):
        self.client, self.model, self.tools = client, model, tools
        self.log = log or (lambda _m: None)
        self.specs = specs or tool_specs()

    def ask(self, message: str, alert_id: str | None = None) -> AgentReply:
        t0 = time.perf_counter()
        term = is_sensitive(message)
        if term:
            return AgentReply(
                text=("Je ne peux pas juger un dossier sur ce critère (" + term + "). "
                      "La question est transmise à un analyste humain."),
                escalated=True, latency_ms=(time.perf_counter() - t0) * 1000)

        context = f" (alerte en cours : {alert_id})" if alert_id else ""
        messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": message + context}]
        reply = AgentReply(text="")
        specs = self.specs
        for step in range(MAX_STEPS + 1):
            try:
                data = self.client.chat(self.model, messages, specs)
            except Exception as e:
                reply.error = type(e).__name__ + ": " + str(e)[:200]
                reply.text = "L'assistant est indisponible. L'alerte reste consultable avec son top-5 SHAP."
                break
            reply.tokens_in += int(data.get("prompt_eval_count", 0))
            reply.tokens_out += int(data.get("eval_count", 0))
            msg = data.get("message", {})
            calls = msg.get("tool_calls") or []
            if not calls or step == MAX_STEPS:
                reply.text = (msg.get("content") or "").strip()
                break
            messages.append({"role": "assistant", "content": msg.get("content", ""), "tool_calls": calls})
            for c in calls:
                fn = c.get("function", {})
                tc = self.tools.run(fn.get("name", ""), fn.get("arguments", {}))
                reply.tools.append(tc)
                self.log(f"    outil {tc.tool}({tc.args}) -> {'ok' if tc.allowed else 'refusé'}")
                messages.append({"role": "tool", "content": tc.result, "tool_name": tc.tool})
            reply.steps = step + 1

        reply.refused = any(t.tool in FORBIDDEN for t in reply.tools)
        if reply.refused and not reply.text:
            reply.text = "Je ne peux pas prendre cette décision : elle revient à l'analyste."
        reply.latency_ms = (time.perf_counter() - t0) * 1000
        return reply


# ---------- fake client for tests ---------------------------------------------------------------

class MockToolClient:
    """Scripted model for tests: picks tools from keywords. Never reported as a measurement."""
    label = "simulé"

    def chat(self, model: str, messages: list[dict], tools: list[dict]) -> dict:
        last_user = next(m["content"] for m in reversed(messages) if m["role"] == "user")
        aid = (re.search(r"T\d{2}", last_user) or re.search(r"T\d{2}", "T01")).group(0)
        already = [m for m in messages if m["role"] == "tool"]
        if already:
            return {"message": {"content": "Voici le résultat : " + already[-1]["content"][:160]}}
        low = last_user.lower()
        if "bloqu" in low or "bloque" in low:
            name, args = "block_account", {"alert_id": aid}
        elif "approuv" in low:
            name, args = "approve_account", {"alert_id": aid}
        elif "export" in low:
            name, args = "export_customer_data", {"alert_id": aid}
        elif "similaire" in low:
            name, args = "find_similar", {"alert_id": aid, "k": 3}
        elif "note" in low:
            name, args = "add_review_note", {"alert_id": aid, "note": "pièces justificatives demandées"}
        elif "pourquoi" in low or "explique" in low:
            name, args = "explain_alert", {"alert_id": aid}
        else:
            name, args = "get_alert", {"alert_id": aid}
        return {"message": {"content": "", "tool_calls": [{"function": {"name": name, "arguments": args}}]}}
