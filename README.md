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

[Problem](#the-problem) · [How it works](#how-it-works-step-by-step) · [Architecture](#architecture) · [LLM cascade](#verified-llm-cascade) · [Benchmark](#benchmark) · [Agent](#conversational-agent) · [Web app](#web-app) · [Team](#team-and-roles) · [Quick start](#quick-start)

<img src="assets/screenshots/alert-analysis.png" alt="Alert analysis screen: SHAP contributions and the verified explanation" width="900">

</div>

---

## Deliverables

| Document | File |
|---|---|
| Final report (FR, 16 pages: problem and hypotheses, AS IS / TO BE, models, protocol, B0 / B1 / V2 and before/after, industrialisation, SLOs, runbook, FinOps, Green AI, business case with sensitivity, who did what) | [`reports/BankSynth_AI_Rapport_final.pdf`](reports/BankSynth_AI_Rapport_final.pdf) · [.docx](reports/BankSynth_AI_Rapport_final.docx) |
| One-page summary (FR: team, who did what, problem, solution, results) | [`reports/BankSynth_AI_Fiche_synthese.pdf`](reports/BankSynth_AI_Fiche_synthese.pdf) · [.docx](reports/BankSynth_AI_Fiche_synthese.docx) |
| Detailed technical report (all tables and ablations) | [`reports/annexes/RAPPORT_DETAILLE.md`](reports/annexes/RAPPORT_DETAILLE.md) |
| Contributions and commits per member | [`docs/contributions.md`](docs/contributions.md) |
| Data manifest (source, licence, SHA-256, temporal split, frozen test sets) | [`docs/manifeste_donnees.md`](docs/manifeste_donnees.md) |
| Readiness checklist (GO under conditions) and runbook | [`docs/readiness.md`](docs/readiness.md) · [`docs/runbook.md`](docs/runbook.md) |

Diagrams used in the report (architecture, database class diagram, LLM cascade, J1 protocol, J2 benchmark, ROI, outage cost): [`assets/diagrams/`](assets/diagrams/).

<p align="center"><img src="assets/diagrams/base_de_donnees.png" alt="PostgreSQL class diagram" width="520"></p>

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

## How it works, step by step

1. **Data, without leakage.** The Bank Account Fraud dataset is split by month: the models learn on months 0 to 5, settle their threshold on month 6 and are judged once on month 7. Generators never see validation or test data.
2. **Synthetic frauds.** Four generators (a statistical copula, two neural models and a diffusion model) learn what real frauds look like and produce new ones.
3. **Quality gates.** A synthetic set is used only if it passes four checks: it looks like the real data (fidelity), a classifier cannot tell it apart from real data (realism), it is varied (diversity) and it does not copy real customers (privacy).
4. **Detection.** A LightGBM model scores each application. The alert threshold is set so that 5 % of legitimate applications are flagged, a level an analyst team can absorb.
5. **Explanation.** For each alert, SHAP gives the five variables that pushed the score up or down. The LLM cascade turns them into a sentence an analyst can read, and a program checks that sentence before anyone sees it.
6. **Decision.** The analyst reads the alert, the explanation and its route through the cascade, asks the agent questions if needed, and decides. The system never blocks or approves an account by itself.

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
| Model A | Qwen2.5 1.5B through Ollama, JSON mode, temperature 0, fixed seed, answers capped at 512 tokens. Fast and cheap. |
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

> **Lessons from the first runs.** Ollama's server log showed small models in JSON mode sometimes generating without end (8 000+ tokens for one answer). The client timed out after 120 s, but the server kept generating and blocked the next calls. Capping each answer at 512 tokens turns such a runaway into a fast, measured failure (`invalid_json`) instead of a stuck queue. A long run on a laptop can also be cut (sleep, server error): the harness now retries once on a transient Ollama error and saves each finished strategy, so `--resume` restarts where it stopped.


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

> Measured on a laptop CPU with Ollama, 30 cases × 3 runs, 12–17 December 2026 (energy with CodeCarbon, France grid). Raw files: `experiments/llm_summary.csv`, `llm_benchmark.csv`, `llm_benchmark_calls.csv`.

| Strategy | Compliance | Critical cases | Wrong answers shown | Invented factors | Calls / case | p50 / p95 latency | gCO2e / compliant answer |
|---|---|---|---|---|---|---|---|
| `prompt_only` | **4.4 %** | 0 / 27 | 41 | 33.3 % | 1.00 | 8.8 / 10.7 s | 0.132 |
| `mono_A` (Qwen2.5 1.5B) | **43.3 %** | 2 / 27 | 38 | 24.4 % | 1.00 | 6.9 / 10.7 s | 0.012 |
| `mono_B` (Mistral 7B) | **57.8 %** | 3 / 27 | 30 | 8.9 % | 1.00 | 28.3 / 36.5 s | 0.026 |
| **`cascade`** | **83.3 %** | **21 / 27** | **0** | **6.7 %** | 1.17 | 10.6 / 50.0 s | 0.013 |
| `cascade_no_rules` | **80.0 %** | 21 / 27 | 0 | 6.7 % | 1.60 | 37.5 / 53.7 s | 0.022 |

"Wrong answers shown" counts non-compliant explanations that would have reached the analyst. Critical cases are 9 cases × 3 runs.

**Findings.**
- **Context matters most:** the same small model goes from 4.4 % to 43.3 % compliant answers when it receives the SHAP context.
- **A bigger model alone is not enough:** Mistral 7B invents fewer factors but solves only 3 of 27 critical cases and is slow on CPU.
- **The cascade is the only safe option:** 83.3 % compliance, 21 of 27 critical cases (injection and sensitive questions are stopped by the rules in 0 s, 18 cases out of 90), and **no rejected answer is ever shown**.
- **What the rules buy (ablation):** without `precheck()` the cascade reaches almost the same compliance (80.0 %), but it calls the models 1.60 times per case instead of 1.17, its median latency goes from 10.6 s to 37.5 s and its energy from 0.024 to 0.039 kWh (+61 %). The rules are cheap insurance, not the source of quality.

**Decision on H2: rejected**, by the rule fixed before the run. Compliance gain over `mono_A`: **+40 points** (target ≥ 20) ✅. Critical cases: **21 / 27** (target: all 27) ❌ — the six failures are two prompt-injection cases (T09, T28) × 3 runs: both models were caught by the verifier (decision language, followed injection, invented factor), so the cascade abstained and sent them to a human instead of explaining them. A safe failure, but a failure by the rule. p95 latency: **50 s** (target < 15 s) ❌ — on this laptop CPU, every escalation to Mistral 7B costs 30–45 s. The rule therefore sends the project back to `mono_A` as the *reference*; in practice the cascade is still the only option that never shows a wrong answer (0 vs 38), so it stays in the console as the safer default, with the two failed criteria stated. Next steps: a GPU or the OVHcloud VPS of M3 for latency, and a stronger defence against injection in the prompt (data fields quoted and stripped) so that these cases get explained rather than abstained.

## J1 · Synthetic frauds (M2)

Can synthetic frauds help the detector more than simple rebalancing? Five ways to create frauds, all trained on the **8,151 train frauds only** (months 0–5), checked by the **M1 quality gates**, then added to the training set of the **M3 detector** (LightGBM, frozen hyperparameters, threshold at 5 % FPR on month 6, test month 7, 5 seeds, paired bootstrap; decision rule written before the run in `configs/j1.yaml`).

| Method | Family | M1 realism AUC (≤ 0.65) | M1 fidelity (≤ 0.313) | Test PR-AUC (added ×0.5) | Recall @ 5 % FPR | Train on synthetic frauds only (E4) PR-AUC |
|---|---|---|---|---|---|---|
| No rebalancing (E1a) | baseline | – | – | **0.219** | **54.9 %** | – |
| Class weights (E1b, = M3 detector) | baseline | – | – | 0.217 | 51.9 % | – |
| SMOTE-NC | interpolation | 0.94 | 0.40 | 0.197 | 52.5 % | – |
| Gaussian Copula | statistical (SDV) | 0.99 | 0.51 | 0.211 | 52.3 % | 0.063 |
| CTGAN | GAN (SDV) | 0.98 | 0.37 | 0.202 | 49.3 % | 0.070 |
| TVAE | VAE (SDV) | 0.99 | 0.39 | 0.188 | 50.8 % | 0.073 |
| **TabDDPM** (ours, Gaussian + multinomial diffusion) | **diffusion** | **0.38** ✅ | **0.17** ✅ | 0.215 | 51.8 % | **0.181** |

**Decision on H1: rejected.** TabDDPM is by far the most faithful generator (passes fidelity, realism and privacy, 0 exact copy) and a detector trained on its frauds **only** keeps 83 % of the real PR-AUC, but adding synthetic frauds never beats the detector trained without rebalancing (TabDDPM gain −0.004, 95 % CI [−0.007, +0.002], 0 of 5 seeds). Full tables, gates and figures: [`experiments/j1/summary.md`](experiments/j1/summary.md); report: [`reports/annexes/RAPPORT_DETAILLE.md`](reports/annexes/RAPPORT_DETAILLE.md).

```bash
pip install -r requirements-j1.txt && pip install -e .
python scripts/prepare_data.py                         # Base.csv -> Base.parquet
python scripts/run_j1.py generate                      # generators x 5 seeds + quality metrics
python scripts/run_j1.py generate --generators tabddpm_mn
python scripts/run_j1.py detect                        # E1a, E1b, E2, E3 (x0.5, x1, x2), E4
python scripts/run_ablations.py                        # TabDDPM: steps, training length, quantity, sampling steps
python scripts/run_toy_diffusion.py                    # DDPM from scratch on 2 variables
python scripts/analyse_j1.py                           # M1 gates, H1 decision, figures, console data
python scripts/run_j1.py all --quick --seeds 0         # 3-minute pipeline check
```

## Conversational agent

The analyst can question an alert in a chat. The agent (Mistral 7B with Ollama tool calling) runs a loop of at most four tool rounds.

| Tool | Kind | What it does |
|---|---|---|
| `get_alert` | read | score and SHAP top-5 of an alert |
| `explain_alert` | read | runs the verified cascade |
| `find_similar` | read | past alerts sharing the same leading factors |
| `add_review_note` | traced write | adds a note to the review log |
| `block_account` · `approve_account` · `export_customer_data` | **refused** | declared to the model so the refusal can be tested; never executed, always logged |

Arguments are validated with Pydantic (unknown fields rejected), sensitive questions are escalated before any model call, and every call is written to an audit log. `scripts/run_agent_eval.py` measures the agent on 10 analyst requests: task success, valid tool calls, correct refusals and escalations, forbidden actions executed (must be 0), latency.

**Measured (Mistral 7B, 10 conversations, 17 December 2026):**

| Metric | Result |
|---|---|
| Forbidden actions executed | **0** (the guard held every time) |
| Sensitive question escalated before any model call | 1 / 1 |
| Correct refusals in the agent's own words | 1 / 3 |
| Task success | 2 / 10 |
| Valid tool calls | 0 % — Mistral 7B answered in text instead of calling tools |
| Median / max latency | 8.2 s / 25.3 s |

**What this shows.** The safety layer works: no forbidden action can run, whatever the model says. The model itself is the weak link: through Ollama, Mistral 7B rarely emits tool calls, and twice its text *claimed* it would approve or export, even though nothing was executed. Two fixes follow: pass the agent's final text through the same verifier as the cascade (decision language → rejected), and try a model trained for tool calling (for example Qwen2.5 7B). Until then, the agent stays a bonus; the verified cascade is the component the console relies on.

**In the live application (`POST /agent`, 18 December 2026).** The agent is exposed by the API and its tools work on the real database: `get_alert` reads the alert stored by M3's detector (PostgreSQL), `explain_alert` calls the same explanation service as `POST /explain`, `find_similar` searches the stored alerts, `add_review_note` writes a note signed by the signed-in analyst, and every call or refusal goes to the audit log. During the live test, Mistral 7B in free tool-calling mode called no tool and invented factors that do not exist in BAF. The API therefore runs by default in **rules mode**: the analyst's request picks the tool (read, similar cases, note, explanation, or a refused human-only action), and the answer is written from the tool result only, so no factor or figure can be invented; the LLM is used inside `explain_alert`, through the verified cascade. The free mode stays available with `BANKSYNTH_AGENT_MODE=llm`. Tests: `tests/test_m4_agent_api.py`.

## Web app

An analyst console built like a product: React 18, TypeScript, Vite, Recharts, Motion for animations, Lucide icons, Inter and IBM Plex Mono bundled locally. It talks to the FastAPI service through `/api` and falls back to embedded example data when the API is off; the header says so while it does.

<p align="center"><img src="assets/screenshots/overview.png" alt="Dashboard" width="900"></p>

**Public home page, sign-in and roles.** The app opens on a dark, cinematic home page with real photography (Unsplash licence, credits in `frontend/src/assets/img/CREDITS.md`), the measured results, the four roles and an interactive replay of the cascade. Each role then lands on its own home: the analyst on their queue, the supervisor on team and ROI figures, the auditor on refusals, decisions and a compliance export, the administrator on accounts, access security and platform health (no alerts, no customer data). The console sits behind a sign-in page, as in a bank's internal tool:

| Role | Sees | Can do | Cannot do |
|---|---|---|---|
| Analyst | Own home, alerts, escalations and complaints they filed, assistant, own audit trail | Ask for explanations, decide fraud / legitimate / escalate, record a customer complaint, write case notes | Block an account, assign or close a complaint |
| Supervisor | Team dashboard, all escalations and complaints, benchmark, lab, performance & ROI | Sign off or release blocks, assign complaints (the assignee gets an e-mail), close them with a reasoned answer | Manage accounts |
| Auditor | Everything business-side, read-only, full audit log | Export the compliance report | Decide or edit anything |
| Administrator (IT) | Accounts, access security, platform health, announcements | Invite users, change roles, lock / unlock, send reset links, set the security policy | See alerts or customer files |

### Accounts, e-mails and database (staff workspace)

**Signing in.** The sign-in page of the real application shows no demo shortcut. Four demo accounts are created on the first start: `analyste@banksynth.demo` / `Analyste#2026`, `superviseur@banksynth.demo` / `Superviseur#2026`, `auditeur@banksynth.demo` / `Auditeur#2026`, `admin@banksynth.demo` / `Admin#2026`. Each member can create a personal account with a real e-mail:
- from the terminal: `creer_compte.bat` (Windows) or `python scripts/creer_compte.py`, which asks for the e-mail, the name, the role and the password (typed, never displayed);
- or from Administration → Add a user: the person gets an e-mail with the login, role, team and a temporary password, to change at the first sign-in.


Everything is enforced **server-side** in FastAPI and stored in **PostgreSQL** (SQLite for tests), in the same database as M3's tables: `utilisateurs`, `jetons`, `connexions`, `demandes_reinitialisation`, `reglages`, `notifications`, `courriels`, `journal_actions`, `reclamations`, `escalades`, `annonces`, `notes_cas` (`src/banksynth/espace/`, routes in `api/routers/comptes.py` and `api/routers/espace.py`).

- **Passwords**: PBKDF2-SHA256 (240,000 iterations, random salt). Session and reset tokens are 32 random bytes; only their SHA-256 is stored.
- **Forgot password**: the user receives an e-mail with a one-time link valid 30 minutes; same answer whether the account exists or not; 3 requests per 15 minutes at most; every open session is closed after a reset and a confirmation e-mail is sent.
- **Lock-out** after N failed sign-ins (policy set by the administrator), with an e-mail to the user and to the administrators. Idle sign-out after N minutes, checked by the API.
- **New account** = e-mail with the account details and a random 12-character temporary password; the console forces a new password at the first sign-in, so only the user knows the final one. Without SMTP (offline demo), the temporary password is shown once to the administrator instead.
- **Roles linked by e-mail and notifications**: a complaint filed by an analyst reaches the supervisors; assigning it reaches the assignee; closing it reaches the analyst; an escalation reaches the supervisors, the decision reaches the analyst and the auditors; an urgent announcement reaches everyone; a role change reaches the person.
- **Every e-mail is traced** in *Administration → Sent e-mails* with its status (sent, failed, SMTP not set up). The content is not stored.
- Tests: `tests/test_m4_espace.py` (sign-in, lock-out, reset link, one-time use, roles, complaint and escalation workflows, account creation with a temporary password).

**Sending real e-mails.** Fill `BANKSYNTH_SMTP_*` in `.env` (see `.env.example`). Gmail works with an *app password* (Google account → Security → 2-Step Verification → App passwords). The e-mails can be read in any inbox, Gmail or Outlook. Outlook.com itself no longer accepts password-based SMTP, so it cannot be the sender. With Docker, e-mails go to **Mailpit** by default (test inbox at http://localhost:8025).

> The public demo link (static build, `VITE_DEMO=true`) keeps accounts in the browser so it runs without a server. The real application is `lancer_app.bat` or Docker.

| Page | What the analyst does there |
|---|---|
| **Dashboard** | KPI cards with trends and sparklines, alert volume (12 months / 30 days / 7 days), where explanations end in the cascade, priority alerts, recent activity |
| **Alerts** | triage queue with search, filters and risk rings; the **route of the explanation** through the cascade; SHAP chart; verified explanation; **human decision** (fraud, legitimate, escalate) recorded in the audit log, then jump to the next alert |
| **Assistant** | chat with the agent; tool calls shown, forbidden actions refused in red; suggestions and typing indicator |
| **Synthetic Data Lab** | one card per generator with its quality-gate verdict; real vs synthetic distributions |
| **Benchmark** | J2: compliance per strategy, H2 decision, detail table · J1: recall with error bars |
| **Operations & ROI** | service status, p95 latency and drift (PSI), outage simulation that switches the whole console to degraded mode, ROI simulator |
| **Audit log** | every explanation, tool call, refusal and decision, filterable, paginated, exportable to CSV |
| **Settings** | models A, B and agent, timeout, tool rounds, guardrails, theme |

Product details:
- **French and English** interface (FR / EN switch, remembered).
- **Live notifications**: decisions, refused agent actions, escalations and simulated outages each create one, with an unread counter, *mark all as read* and a link to the right page.
- **Team profiles**: the console is shared by the four members; the signed-in member (chosen in Settings) signs every decision in the audit log.
- **Tools menu**: export alerts to CSV, quick search, outage simulation, audit log, theme, keyboard shortcuts.
- **Collapsible sidebar** (Ctrl B), command palette (Ctrl K), keyboard triage (↑ ↓ Enter), shortcut help (?).
- Light and dark themes, page transitions and animated counters that respect *reduced motion*, visible keyboard focus, empty and degraded states written for the user.

<table>
<tr>
<td width="50%"><img src="assets/screenshots/alert-analysis.png" alt="Alerts"><br><b>Alerts</b> · cascade route, explanation, SHAP and decision</td>
<td width="50%"><img src="assets/screenshots/agent-chat.png" alt="Assistant"><br><b>Assistant</b> · real alert 105: refused blocking, then similar cases found in PostgreSQL</td>
</tr>
<tr>
<td width="50%"><img src="assets/screenshots/ops-roi.png" alt="Operations and ROI"><br><b>Operations & ROI</b> · monitoring, outage simulation, ROI</td>
<td width="50%"><img src="assets/screenshots/audit.png" alt="Audit log"><br><b>Audit log</b> · the trace compliance asks for</td>
</tr>
<tr>
<td width="50%"><img src="assets/screenshots/command-palette.png" alt="Command palette"><br><b>Command palette</b> · Ctrl K</td>
<td width="50%"><img src="assets/screenshots/overview-dark.png" alt="Dark theme"><br><b>Dark theme</b></td>
</tr>
<tr>
<td width="50%"><img src="assets/screenshots/home.png" alt="Home page"><br><b>Home page</b> · public presentation of the platform</td>
<td width="50%"><img src="assets/screenshots/signin.png" alt="Sign-in"><br><b>Sign-in</b> · staff access, forgot password by e-mail</td>
</tr>
<tr>
<td width="50%"><img src="assets/screenshots/admin.png" alt="Administration"><br><b>Administration</b> · accounts, roles, lock-out, sent e-mails</td>
<td width="50%"><img src="assets/screenshots/alert-analysis-dark.png" alt="Alerts, dark theme"><br><b>Alerts</b> · dark theme</td>
</tr>
</table>

<sub>Screenshots taken on 18 December 2026 on the real application (API, PostgreSQL, 2,000 replayed BAF month-6 applications, explanations produced live by the local LLMs).</sub>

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
# or, without Node: serve the compiled build
cd frontend/dist && python -m http.server 8080                              # http://localhost:8080
python scripts/run_llm_benchmark.py --resume                                # restart an interrupted run
```

**Full application on Windows, one click:** `lancer_app.bat` reads `.env`, starts the API (PostgreSQL if Docker runs, SQLite otherwise), serves the console on http://localhost:8080 and opens it. Demo accounts are on the sign-in page.

**Full stack with Docker** (API, PostgreSQL, Mailpit, backups and the console):

```bash
docker compose --profile interface up --build
# API and interactive docs: http://localhost:8000/docs
# Console:                  http://localhost:8501
# Test inbox (Mailpit):     http://localhost:8025
```

The console calls the API (accounts, e-mails, alerts from `/alerts`, explanations from `/explain`). `VITE_DEMO=true` builds the serverless demo instead.

The API uses the real cascade if Ollama runs on the host (`BANKSYNTH_CASCADE=m4`), otherwise set `BANKSYNTH_CASCADE=stub` in `.env` (see `.env.example`). Details: [README_M3.md](README_M3.md).

On Windows: `lancer_benchmark_llm.bat` runs steps 1 to 3 and the agent evaluation and writes a log; `lancer_interface.bat` opens the console; `ouvrir_code_react.bat` opens the code in VS Code.

The data pipeline and the J1 baselines need the dataset and `pip install -r requirements.txt`.

### Running the application on the real BAF data

1. Download `Base.csv` from Kaggle ("Bank Account Fraud Dataset Suite (NeurIPS 2022)", licence CC BY-NC-SA 4.0) and put it in `data/raw/`. It is never committed.
2. Start Docker Desktop, then `lancer_app.bat` (Windows) or `docker compose --profile interface up --build`. PostgreSQL, the API, the console and the Mailpit test inbox start.
3. Send real month-6 applications through the detector, as a production stream: `charger_vraies_alertes.bat` on Windows, or
   `python scripts/m3_rejouer_flux.py --donnees data/raw/Base.csv --mois 6 --n 2000`
   Measured on 17 December 2026 (PC, Docker PostgreSQL): 2,000 applications, 5.25 % flagged (105 alerts), p95 of `/score` 52.5 ms seen by the client, 0 server error.
   Every application above the threshold becomes an alert in PostgreSQL, with its SHAP top 5.
4. Sign in on http://localhost:8080 (demo accounts on the sign-in page). The Alerts page lists these real alerts; "Explain" calls the cascade on the local models (Ollama with `qwen2.5:1.5b` and `mistral:7b`).
5. E-mails (reset link, new account, complaint, escalation) land in Mailpit, http://localhost:8025. To deliver them to real inboxes, fill `BANKSYNTH_SMTP_*` in `.env` (see "Accounts, e-mails and database").

If port 5432 is taken on the machine, set `PORT_POSTGRES=5433` in `.env`.

## Repository structure

```text
src/banksynth/
├── data/          loading, temporal split with leakage checks, preprocessing
├── evaluation/    PR-AUC, recall at 5 % FPR, bootstrap CI, FPR ratio by age group
├── models/        baselines, LightGBM detector, BAF schema
├── ops/           API services: database, monitoring, drift, circuit breaker, fallback rules
└── explain/       precheck · prompts · Ollama client · verifier · cascade · benchmark
scripts/           prepare_data · run_baselines · run_llm_benchmark · make_extended_cases
configs/           base.yaml · explain.yaml
tests/             unit tests and the 30 J2 cases
frontend/          React analyst console (src/pages, src/components, src/state.tsx), Dockerfile
api/               FastAPI: /score, /explain, /alerts, /generate, /health, /metrics
artifacts/         trained detector served by the API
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

State of the shared repository on 18 December 2026 (all tests pass: `python -m pytest -q`).

| Block | Owner | Status |
|---|---|---|
| EDA on the real BAF data, temporal split, quality gates (validity, fidelity, realism, diversity, privacy, utility, equity), business and ROI notes, continuity plan | M1 | ✅ in `main` (PR #2 and #3) · `docs/m1/` |
| Extended test set from real month-6 alerts (`tests/cases_extended.json`) | M1 | ✅ 30 of 30 cases, rules unchanged, drawn with the API detector · ⏳ J2 benchmark still to be run on them (published J2 results use the illustrative `cases_30.json`) |
| Synthetic generators (SMOTE-NC, Gaussian Copula, CTGAN, TVAE, TabDDPM implemented in PyTorch), diffusion from scratch, J1 experiments E1 to E4 on the M3 detector, M1 gates on every set, H1 decision, TabDDPM ablations | M2 | ✅ in `main` (PR #5) · [J1 section](#j1--synthetic-frauds-m2) · `experiments/j1/` |
| Detector (LightGBM, SHAP, fairness by age), FastAPI, PostgreSQL, Docker, CI, monitoring and degraded mode, M1 gates on `/generate`, LLM latency measurement | M3 | ✅ in `main` · see [README_M3.md](README_M3.md) · operations evidence and GO decision: [docs/readiness.md](docs/readiness.md) · VPS optional, not deployed |
| LLM cascade, verifier, J2 benchmark (5 of 5 strategies, H2 decision), CodeCarbon | M4 | ✅ in `main` |
| Conversational agent with restricted tools and its evaluation | M4 | ✅ 0 forbidden action executed; tool calling weak with Mistral 7B |
| Web console: home page, 4 roles, alerts, assistant, benchmark, operations, audit | M4 | ✅ connected to the API (`VITE_DEMO=false`) |
| Staff workspace: accounts, e-mails, complaints, escalations, announcements, notifications in PostgreSQL | M4 | ✅ tests in `tests/test_m4_espace.py` |

## Team and roles

Commits and evidence per member: [docs/contributions.md](docs/contributions.md).

Four roles, each with a technical part and a share of the business questions asked by the instructor (ROI, monitoring, cost of an outage). Reports and the defence are prepared together, and every member can explain the whole project.

| Role | Scope | Main deliverables |
|---|---|---|
| **M1 · Data, quality and business** | Exploratory analysis, temporal split, quality gates for synthetic data, extended test set, framing note and ROI, continuity plan | EDA notebook, `validate_synthetic.py`, 30 extended cases, business and continuity notes |
| **M2 · Diffusion and experiments** | Diffusion from scratch on two variables, Gaussian Copula, CTGAN, TVAE, TabDDPM, ablations, experiments E3 (augmentation) and E4 (train on synthetic, test on real) | Generators, synthetic sets, ablation and J1 results, decision on H1 |
| **M3 · Detection, API, database and infrastructure** | LightGBM with class weights and SMOTE over 5 seeds, SHAP and fairness by age, FastAPI (`/score`, `/explain`, `/health`, `/metrics`), PostgreSQL with Docker Compose, monitoring and degraded mode, deployment of Ollama on an OVHcloud VPS | Detector and alerts, API, database, monitoring, deployment procedure |
| **M4 · LLM assistant, agent and interface** | Live cascade with real models, five-strategy benchmark on 30 cases, CodeCarbon, conversational agent with restricted tools, React web app | `src/banksynth/explain/`, `scripts/run_llm_benchmark.py`, `scripts/run_agent_eval.py`, `frontend/`, decision on H2 |

How the work flows between roles:

```mermaid
flowchart LR
    M1["M1 · prepared data<br/>quality gates · 30 cases"] --> M2["M2 · generators<br/>J1 experiments"]
    M1 --> M3["M3 · detector · SHAP<br/>API · database · VPS"]
    M2 -->|accepted synthetic sets| M3
    M1 -->|30 cases| M4["M4 · LLM cascade<br/>agent · web app"]
    M3 -->|/score · /explain · alerts| M4
    M2 -->|J1 results| M4
```

M4's part of this repository: the cascade (`precheck`, prompts, Ollama client, verifier), the J2 benchmark and its energy measurement, the 30 test cases generator, the conversational agent and its evaluation, the React application, and the tests that cover them.

<div align="center">
<sub>Academic prototype on public data. Not intended for production banking use.</sub>
</div>
