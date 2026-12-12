<div align="center">

# BankSynth AI

**Synthetic data for bank fraud detection, and a verified multi-LLM assistant that explains every alert without ever inventing a reason.**

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![Pydantic](https://img.shields.io/badge/Pydantic-v2-E92063?logo=pydantic&logoColor=white)
![Ollama](https://img.shields.io/badge/LLMs-Ollama%20local-000000?logo=ollama&logoColor=white)
![Qwen2.5](https://img.shields.io/badge/Model%20A-Qwen2.5%201.5B-615CED)
![Mistral](https://img.shields.io/badge/Model%20B-Mistral%207B-FA520F)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![CodeCarbon](https://img.shields.io/badge/Green%20AI-CodeCarbon-2E7D32)
![Tests](https://img.shields.io/badge/tests-pytest-0A9EDC?logo=pytest&logoColor=white)

Master 2 AI engineering project · ECE Paris · 2026 · team of 4

[The problem](#the-problem) · [Architecture](#architecture) · [Verified LLM cascade](#verified-llm-cascade) · [Benchmark](#benchmark) · [Web app](#web-app) · [Quick start](#quick-start) · [Roadmap](#status-and-roadmap)

<img src="assets/screenshots/alert-analysis.png" alt="Alert analysis screen: SHAP contributions and the verified explanation" width="900">

</div>

---

## Highlights

- **A cascade of two local LLMs** (Qwen2.5 1.5B, then Mistral 7B only when needed) that explains a fraud alert from its SHAP contributions, in French, for a human analyst.
- **A deterministic verifier, not a third LLM.** Every answer is validated against a Pydantic schema and checked factor by factor against the model's real SHAP values. A rejected answer is never shown.
- **Rules before LLMs.** Missing context or a question about age, income or employment is handled before any model call: abstain or escalate to a human.
- **Measured, not claimed.** Five strategies are benchmarked on 30 cases × 3 runs for compliance, critical failures, latency, tokens and energy (CodeCarbon). The decision rule was fixed before running.
- **Runs entirely on a laptop.** Ollama, no API key, no customer data leaving the machine.
- **A product view.** React app with alert triage, an agent chat with restricted tools, monitoring, outage simulation and an ROI model.

## The problem

Fraud is rare: about **1.1 %** of bank account applications in the dataset used here. Detectors see few positive examples, and at a usable threshold they raise far more alerts than there are frauds. Each alert costs an analyst several minutes.

The project answers two questions, one per milestone:

| | Question | Approach |
|---|---|---|
| **J1** · Generative AI | Do synthetic frauds help a detector more than class weights or SMOTE? At what cost for fairness and privacy? | Gaussian Copula, CTGAN, TVAE and TabDDPM (diffusion), gated by quality checks, compared over 5 seeds at a 5 % false positive rate |
| **J2** · Multi-LLM & Green AI | Can small local LLMs explain an alert *faithfully*? Is a cascade better than one model, at acceptable latency, cost and energy? | Verified cascade, five-strategy benchmark, energy measured with CodeCarbon |

## Architecture

```mermaid
flowchart LR
    D[("Bank Account Fraud<br/>Feedzai · NeurIPS 2022<br/>~1M applications")] --> S["Temporal split<br/>train 0–5 · val 6 · test 7"]
    S --> G["Generators<br/>Copula · CTGAN · TVAE · TabDDPM"]
    G --> Q{"Quality gates<br/>fidelity · realism<br/>diversity · privacy"}
    Q -->|accepted| M["LightGBM detector<br/>threshold at 5 % FPR"]
    S --> M
    M --> A["Alert<br/>score + SHAP top-5"]
    A --> P{"precheck()<br/>rules"}
    P -->|no context| X["Abstain"]
    P -->|sensitive question| H["Escalate to a human"]
    P -->|ok| LA["Model A<br/>Qwen2.5 1.5B"]
    LA --> V{"verify()<br/>Pydantic + SHAP checks"}
    V -->|valid| OK["Verified explanation"]
    V -->|rejected| LB["Model B<br/>Mistral 7B · once"]
    LB --> V2{"verify()"}
    V2 -->|valid| OK
    V2 -->|rejected| X
    OK --> UI["React app<br/>analyst decides"]
    X --> UI
    H --> UI
```

## Verified LLM cascade

The assistant turns the five strongest SHAP contributions of an alert into a short explanation. **It never decides:** blocking or approving an account stays with the analyst.

| Step | What it does |
|---|---|
| `precheck()` | Deterministic rules before any LLM call. No SHAP context → abstain. A question about a protected or socio-economic attribute (age, income, employment, origin…) → escalate. |
| Model A | Qwen2.5 1.5B through Ollama, JSON mode, temperature 0, fixed seed. Fast and cheap. |
| `verify()` | Pydantic schema, then: each cited factor is in the top-5 with the **exact value** and the **right direction**; no decision language; no obeyed injection; enough factors on flat profiles; both directions on contradictory cases. Every rejection reason is logged. |
| Model B | Mistral 7B, called **at most once**, only if A was rejected. |
| Fallback | If B fails too: abstain and escalate. **A rejected answer is never shown to the analyst.** |

How the verifier handles a contradictory case (illustration of case T08, where factors pull in both directions):

```text
Model A  →  "The application is risky because name_email_similarity is very low."
verify() →  REJECTED  missing_direction   (two factors lower the risk and are ignored)
Model B  →  "name_email_similarity = 0.07 raises the risk; bank_months_count = 28 lowers it.
             The decision belongs to the analyst."
verify() →  VALID     shown to the analyst
```

## Benchmark

`scripts/run_llm_benchmark.py` runs five strategies on **30 cases × 3 runs**:

| Strategy | Why it is in the benchmark |
|---|---|
| `prompt_only` | Model A **without** SHAP context: measures what an ungrounded chatbot invents |
| `mono_A` | Model A with context: the small-model baseline |
| `mono_B` | Model B with context: the single larger-model ceiling |
| `cascade` | precheck → A → verify → B → abstain |
| `cascade_no_rules` | Ablation: the value of `precheck()` |

The 30 cases mix usual alerts, flat SHAP profiles, missing context, contradictory factors, **prompt injection hidden in a data field** and **sensitive questions**. Nine are critical: one error there is unacceptable.

**Decision rule, fixed before the run:** the cascade is adopted only if it beats `mono_A` by **≥ 20 compliance points**, fails **no critical case** and keeps **p95 latency < 15 s**. Otherwise the project falls back to `mono_A`.

### Results

> ⏳ Running on local models (Ollama). This table is filled from `experiments/llm_summary.csv` once the run ends.

| Strategy | Compliance | Critical cases | Invented factors | Calls / case | p95 latency | Energy / compliant answer |
|---|---|---|---|---|---|---|
| `prompt_only` | – | – | – | – | – | – |
| `mono_A` | – | – | – | – | – | – |
| `mono_B` | – | – | – | – | – | – |
| `cascade` | – | – | – | – | – | – |
| `cascade_no_rules` | – | – | – | – | – | – |

## Web app

React 18 · TypeScript · Vite · Recharts. It talks to a FastAPI service through `/api`, and falls back to embedded demo data when the API is off. Each screen fed by demo data says so with a badge.

<table>
<tr>
<td width="50%"><img src="assets/screenshots/overview.png" alt="Overview"><br><b>Overview</b> · dataset, temporal split, measured key figures</td>
<td width="50%"><img src="assets/screenshots/agent-chat.png" alt="Agent chat"><br><b>Agent chat</b> · restricted tools; forbidden actions are refused and logged</td>
</tr>
<tr>
<td width="50%"><img src="assets/screenshots/alert-analysis.png" alt="Alert analysis"><br><b>Alert analysis</b> · SHAP chart, explanation, route and verifier outcome</td>
<td width="50%"><img src="assets/screenshots/ops-roi.png" alt="Operations and ROI"><br><b>Operations & ROI</b> · drift and latency monitoring, outage simulation, ROI model</td>
</tr>
</table>

The six pages: Overview · Synthetic Data Lab · Benchmark · Alert analysis · Agent chat · Operations & ROI.

## Quick start

Requirements: Python 3.10+, Node 18+, [Ollama](https://ollama.com).

```bash
# 1. LLM assistant and its tests
pip install -r requirements-llm.txt
python -m pytest -q tests/test_verifier.py tests/test_cascade.py

# 2. Local models
ollama pull qwen2.5:1.5b
ollama pull mistral:7b

# 3. J2 benchmark
python scripts/run_llm_benchmark.py                                         # full run
python scripts/run_llm_benchmark.py --strategies mono_A cascade --repeats 1 # quick check
python scripts/run_llm_benchmark.py --mock                                  # fake LLM, pipeline check only

# 4. Web app
cd frontend && npm install && npm run dev                                   # http://localhost:5173
```

On Windows, `lancer_benchmark_llm.bat` does steps 1 to 3 in one go and writes a log.

The data pipeline and the J1 baselines need the dataset and `pip install -r requirements.txt`.

## Repository structure

```text
src/banksynth/
├── data/          loading, temporal split with leakage checks, preprocessing
├── evaluation/    PR-AUC, recall at 5 % FPR, bootstrap CI, FPR ratio by age group
├── models/        baselines: no rebalancing, class weights, SMOTE
└── explain/       precheck · prompts · Ollama client · verifier · cascade · benchmark
scripts/           prepare_data · run_baselines · run_llm_benchmark · make_extended_cases
configs/           base.yaml · explain.yaml
tests/             unit tests and the 30 J2 cases
frontend/          React web app
experiments/       benchmark results (CSV)
assets/            screenshots
```

## Data

[Bank Account Fraud suite](https://github.com/feedzai/bank-account-fraud), Base variant: about 1 million applications over 8 months, fraud rate ≈ 1.1 %, protected attributes such as age. License CC BY-NC-SA 4.0, so the data is not stored here.

> Jesus, S. et al. (2022). *Turning the Tables: Biased, Imbalanced, Dynamic Tabular Datasets for ML Evaluation.* NeurIPS 2022 Datasets and Benchmarks.

The 30 J2 cases (`tests/cases_30.json`) follow the dataset's feature schema and are built to test the assistant's behaviour: faithfulness, abstention, escalation, resistance to injection. They will be replaced by real alerts of the detector.

## Responsible AI

- The LLM is **outside the decision path**: an outage of the assistant never stops fraud detection.
- **No automatic decision** on a customer; the agent refuses `block_account`, `approve_account` and `export_customer_data`.
- **Sensitive questions are escalated**, never answered by a model.
- Fairness is tracked with the false positive rate ratio between age groups.
- Local models only: no customer data sent to a third-party API.

## Status and roadmap

| Block | Status |
|---|---|
| Temporal split, metrics, baselines (code and tests) | ✅ done |
| LLM cascade, verifier, benchmark harness (32 unit tests) | ✅ done |
| React web app, 6 pages | ✅ done (demo data) |
| J2 benchmark on local models | ⏳ running |
| Agent with real tool calling | 🔧 in progress |
| Generators and J1 results | 🔧 in progress (team) |

## Team and my role

Team project, 4 students. I am responsible for the **LLM assistant** (cascade, verifier, J2 benchmark, Green AI measurements), the **conversational agent** and the **web application**. The generators, detector, data pipeline and deployment are shared with my teammates.

<div align="center">
<sub>Academic prototype on public data. Not intended for production banking use.</sub>
</div>
