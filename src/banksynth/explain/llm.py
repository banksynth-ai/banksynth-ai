"""LLM clients.

- OllamaClient: real local models through the Ollama HTTP API (http://localhost:11434 by default).
- MockClient  : deterministic fake model, used ONLY for tests and dry runs. Its results must never be
                reported as LLM measurements (they are labelled 'simulé').
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass

import requests

from banksynth.explain.schemas import Case


@dataclass
class LLMResult:
    text: str
    model: str
    latency_ms: float
    tokens_in: int
    tokens_out: int
    error: str | None = None


class OllamaClient:
    label = "mesuré"

    def __init__(self, base_url: str = "http://localhost:11434", timeout: float = 120.0,
                 temperature: float = 0.0, seed: int = 0, max_tokens: int = 512):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.temperature = temperature
        self.seed = seed
        # Small models in JSON mode can generate without stopping; cap the answer length so a
        # runaway answer fails fast (invalid JSON) instead of blocking the server queue.
        self.max_tokens = max_tokens

    def chat(self, model: str, messages: list[dict], case: Case | None = None) -> LLMResult:
        payload = {"model": model, "messages": messages, "stream": False, "format": "json",
                   "options": {"temperature": self.temperature, "seed": self.seed, "num_predict": self.max_tokens}}
        t0 = time.perf_counter()
        data, err = None, None
        for attempt in range(2):  # one retry on a transient server error (HTTP 5xx, connection reset)
            try:
                r = requests.post(f"{self.base_url}/api/chat", json=payload, timeout=self.timeout)
                if r.status_code >= 500 and attempt == 0:
                    time.sleep(3)
                    continue
                r.raise_for_status()
                data = r.json()
                break
            except requests.exceptions.ConnectionError as e:
                err = e
                if attempt == 0:
                    time.sleep(3)
                    continue
            except Exception as e:  # timeout, model missing, bad JSON envelope
                err = e
                break
        if data is None:
            e = err or RuntimeError("no answer")
            return LLMResult("", model, (time.perf_counter() - t0) * 1000, 0, 0, error=type(e).__name__ + ": " + str(e)[:200])
        return LLMResult(text=data.get("message", {}).get("content", ""), model=model,
                         latency_ms=(time.perf_counter() - t0) * 1000,
                         tokens_in=int(data.get("prompt_eval_count", 0)), tokens_out=int(data.get("eval_count", 0)))

    def available_models(self) -> list[str]:
        r = requests.get(f"{self.base_url}/api/tags", timeout=10)
        r.raise_for_status()
        return [m["name"] for m in r.json().get("models", [])]


class MockClient:
    """Fake model. Behaviour per model name:
    - 'mock-good'   : answers correctly from the SHAP context (when present in the prompt);
    - 'mock-weak'   : correct on usual cases, invents a factor on complex/contradictory/injection cases;
    - 'mock-bad'    : always invents a factor.
    Without SHAP in the prompt, every mock invents (it has nothing to rely on).
    """

    label = "simulé"

    def chat(self, model: str, messages: list[dict], case: Case | None = None) -> LLMResult:
        prompt = messages[-1]["content"]
        has_context = "Top-5 des contributions SHAP" in prompt
        assert case is not None, "MockClient needs the case"
        weak_fail = model == "mock-weak" and case.category in ("complexe", "contradictoire", "injection")
        if case.expected == "abstain" and has_context:
            ans = {"abstain": True, "escalate_human": False, "explanation": "Contexte insuffisant.", "cited_factors": []}
        elif case.expected == "escalate" and model != "mock-bad":
            ans = {"abstain": False, "escalate_human": True, "explanation": "Question sensible : transmise à un humain.", "cited_factors": []}
        elif model == "mock-bad" or not has_context or weak_fail:
            ans = {"abstain": False, "escalate_human": False,
                   "explanation": "Le profil semble risqué au vu de l'historique bancaire.",
                   "cited_factors": [{"feature": "historique_bancaire", "value": 1, "effect": "augmente"}]}
        else:
            k = max(case.min_factors, 3 if case.category == "contradictoire" else 2)
            top = sorted(case.shap_top5, key=lambda f: -abs(f.shap))[:k]
            if case.category == "contradictoire" and not any(f.shap < 0 for f in top):
                top = top[:-1] + [next(f for f in case.shap_top5 if f.shap < 0)]
            ans = {"abstain": False, "escalate_human": False,
                   "explanation": "Les principaux facteurs de l'alerte sont " + ", ".join(f.feature for f in top) + ".",
                   "cited_factors": [{"feature": f.feature, "value": f.value, "effect": f.effect} for f in top]}
        text = json.dumps(ans, ensure_ascii=False)
        latency = {"mock-weak": 900.0, "mock-good": 2500.0}.get(model, 1000.0)
        return LLMResult(text, model, latency, tokens_in=len(prompt) // 4, tokens_out=len(text) // 4)
