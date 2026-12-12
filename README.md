# BankSynth AI

**Synthetic data for bank fraud detection, and a verified multi-LLM assistant that explains fraud alerts to analysts.**

Master 2 project in AI engineering (ECE Paris, 2026), built by a team of 4 in four sprints.
The project has two milestones: generative AI for tabular data (J1) and a multi-LLM assistant with an energy and cost study (J2).

> Academic prototype. It runs on public data and makes no automatic decision about any customer.

![Python](https://img.shields.io/badge/Python-3.10+-3776AB) ![React](https://img.shields.io/badge/React-18-61DAFB) ![Ollama](https://img.shields.io/badge/LLM-Ollama%20(local)-black) ![Pydantic](https://img.shields.io/badge/Pydantic-v2-E92063) ![License](https://img.shields.io/badge/data-CC%20BY--NC--SA%204.0-lightgrey)

## The problem

Fraud is rare (about 1% of bank account applications in the dataset we use), so detectors see few examples of it.
The detector also raises far more alerts than there are frauds, and each alert costs an analyst several minutes.
This project asks two questions:

1. **J1:** do synthetic frauds produced by generative models (copulas, GANs, VAEs, diffusion) help a detector more than simple answers such as class weights or SMOTE? And what do they do to fairness and privacy?
2. **J2:** can small local LLMs explain an alert to an analyst *faithfully* (only with the factors the model actually used), and is a cascade of two models better than one, at an acceptable latency, cost and energy?

## Architecture

```
 Bank Account Fraud dataset (Feedzai, NeurIPS 2022)
        │  temporal split: train months 0–5 · validation 6 · test 7
        ▼
 Generators ── quality gates ──► LightGBM detector ──► alert + SHAP top-5
 (Copula, CTGAN, TVAE,          (5 % FPR threshold)            │
  TabDDPM, SMOTE-NC)                                           ▼
                                   precheck() rules ──► model A  Qwen2.5 1.5B
                                          │                    │
                                          │              verify() — Pydantic + checks
                                          │                    │ rejected
                                          │                    ▼
                                          │             model B  Mistral 7B (once)
                                          │                    │ rejected
                                          ▼                    ▼
                                 abstain / escalate to a human analyst
                                                               │
                                     FastAPI ──► React web app (6 pages)
```

## J2 — verified LLM cascade (my part)

The assistant rephrases the SHAP top-5 contributions of an alert in French for a fraud analyst. **It never decides.**

- **`precheck()`**: deterministic rules before any LLM call. No SHAP context → abstain. Question about age, income, employment and other protected or socio-economic attributes → escalate to a human.
- **Model A** (Qwen2.5 1.5B, via Ollama, JSON mode, temperature 0) writes the explanation.
- **`verify()`** is a program, not a third LLM. It validates the JSON with Pydantic, then checks that every cited factor is in the SHAP top-5 with the exact value and the right direction. It also rejects decision language ("refuse", "block", "approve"…), obeyed prompt injections hidden in data fields, too few factors on complex cases, and contradictory cases explained in one direction only. Every rejection reason is logged.
- **Model B** (Mistral 7B) is called at most once, only if A's answer is rejected. If B fails too, the system abstains and escalates. **A rejected answer is never shown.**

### Benchmark

`scripts/run_llm_benchmark.py` compares five strategies on 30 cases × 3 runs:

| Strategy | What it measures |
|---|---|
| `prompt_only` | model A without SHAP context: what the LLM invents when it is not grounded |
| `mono_A` | model A with SHAP context: the single small model baseline |
| `mono_B` | model B with SHAP context: the quality ceiling of a single larger model |
| `cascade` | precheck → A → verify → B → abstain |
| `cascade_no_rules` | ablation: the cascade without `precheck()` |

The 30 cases cover usual alerts, complex alerts (flat SHAP profile), missing context, contradictory factors, prompt injection in a data field and sensitive questions. 9 of them are critical: a single error there is unacceptable.

Measured per strategy: compliance rate, critical cases passed, rejected answers that would reach the analyst, invented-factor rate, LLM calls per case, p50 / p95 latency, tokens, and energy with CodeCarbon (kWh and gCO2e per compliant answer, French grid intensity).

**Decision rule, fixed before running:** the cascade is adopted only if it beats `mono_A` by at least 20 compliance points, fails no critical case and keeps p95 latency under 15 s. Otherwise the project falls back to `mono_A`.

**Results:** to be published here after the run on local models (`experiments/llm_summary.csv`).

## Web application

React 18 + TypeScript + Vite + Recharts. It talks to a FastAPI service through `/api`, and runs on embedded demo data when the API is off. Each screen that uses demo data says so with a badge.

| Page | Content |
|---|---|
| Overview | dataset, temporal split, measured key figures |
| Synthetic Data Lab | quality gates per generator (fidelity, realism, diversity, privacy) |
| Benchmark | J1 recall with confidence intervals; J2 strategies and the decision rule |
| Alert analysis | alert queue, SHAP chart, explanation with its route and verifier outcome |
| Assistant (chat) | agent with restricted tools; forbidden actions are refused and logged |
| Operations & ROI | latency and drift monitoring, outage simulation (degraded mode), ROI simulator |

## Repository

```
src/banksynth/
  data/         loading, temporal split with leakage checks, preprocessing
  evaluation/   PR-AUC, recall at 5 % FPR, bootstrap CI, FPR ratio by age group
  models/       baselines (no rebalancing, class weights, SMOTE)
  explain/      precheck, prompts, Ollama client, verifier, cascade, benchmark
scripts/        prepare_data.py · run_baselines.py · run_llm_benchmark.py · make_extended_cases.py
configs/        base.yaml · explain.yaml
tests/          unit tests (split, metrics, verifier, cascade) and the 30 J2 cases
frontend/       React web application
experiments/    benchmark results (CSV)
```

## Run it

Requirements: Python 3.10+, Node 18+, [Ollama](https://ollama.com).

```bash
pip install -r requirements-llm.txt
python -m pytest -q

ollama pull qwen2.5:1.5b
ollama pull mistral:7b
python scripts/run_llm_benchmark.py                         # full J2 benchmark
python scripts/run_llm_benchmark.py --strategies mono_A cascade --repeats 1   # quick check
python scripts/run_llm_benchmark.py --mock                  # fake LLM: pipeline check only

cd frontend && npm install && npm run dev                   # http://localhost:5173
```

The data pipeline and the J1 baselines need the dataset (see below) and `pip install -r requirements.txt`.

## Data

[Bank Account Fraud suite](https://github.com/feedzai/bank-account-fraud), Base variant: about 1 million applications over 8 months, fraud rate about 1.1 %. License CC BY-NC-SA 4.0, so the data is not stored in this repository.

> Jesus, S. et al. (2022). *Turning the Tables: Biased, Imbalanced, Dynamic Tabular Datasets for ML Evaluation.* NeurIPS 2022 Datasets and Benchmarks.

The J2 cases in `tests/cases_30.json` use the dataset's feature schema. They are built to test the assistant's behaviour (faithfulness, abstention, escalation, injection resistance), and will be replaced by real alerts of the detector.

## Team and my role

Team of 4 students. I am responsible for the **LLM assistant** (cascade, verifier, J2 benchmark, Green AI measurements), the **conversational agent** and the **web application**. The generators, detector, data pipeline and deployment are shared with my teammates.

## Status

| Block | Status |
|---|---|
| Temporal split, metrics, baselines (code and tests) | done |
| LLM cascade, verifier, benchmark harness (32 unit tests) | done |
| React web app (6 pages, demo data) | done |
| J2 benchmark on local models | running |
| Generators and J1 results | in progress (team) |
| Agent with real tool calling | planned |
