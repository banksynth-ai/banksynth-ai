"""J2 — explanation of fraud alerts by a cascade of two local LLMs.

Pipeline (presentation of 23/11/2026):
    precheck (rules) -> model A (Qwen2.5 1.5B) -> verify() -> model B (Mistral 7B) if A rejected -> abstain + human escalation

The LLM never decides anything: it rephrases the top-5 SHAP contributions for a fraud analyst.
"""
