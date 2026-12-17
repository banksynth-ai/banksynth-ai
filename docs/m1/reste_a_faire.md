# État de la partie M1 (17/12/2026)

| Élément | État | Preuve |
|---|---|---|
| EDA sur `Base.csv`, découpage temporel | fait, mesuré | `resultats_eda_gates.md` |
| Quality gates (validité à équité) et tests | fait ; appliquées aux générateurs de M2 | `experiments/j1/gates_m1.csv` |
| Jeu de 30 cas réels | fait, 30 sur 30 | `tests/cases_extended.json`, `regles_cas_30.md` |
| Business case avec les valeurs mesurées | fait | `business.md`, section 10 |
| Coût « tout bloquer » et seuil du VPS | écarts expliqués | `continuite.md`, `business.md` |
| Mode dégradé testé | fait par M3 | `docs/readiness.md` |

## Ce qui reste

1. **M1 relit et valide** les chiffres et les hypothèses de `business.md`.
2. **M4 lance le benchmark J2** sur les 30 cas réels, avec Ollama :
   `python scripts/run_llm_benchmark.py --cases tests/cases_extended.json --out experiments/j2_cas_reels`
3. **Chronométrer** l'analyse d'une alerte avec et sans explication : 10 min et 3 min gagnées restent des hypothèses.
4. Vérifier le prix de l'API Mistral et le devis du VPS avant de les citer.
