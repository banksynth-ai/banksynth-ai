# Manifeste des données

| Champ | Valeur |
|---|---|
| Jeu de données | Bank Account Fraud (BAF), variante `Base.csv`, Feedzai, NeurIPS 2022 |
| Source | Kaggle, `sgpjesus/bank-account-fraud-dataset-neurips-2022` |
| Licence | CC BY-NC-SA 4.0 (usage non commercial) : le fichier n'est jamais versé dans Git (`data/raw/` est ignoré) |
| Taille | 1 000 000 lignes, 32 colonnes, 213 Mo |
| Empreinte SHA-256 de `Base.csv` | `7bf10a37ce07e72e14c1b09e5efee3d27261baff4facc7da767b0474dcf9b809` |
| Données personnelles | Données synthétiques publiées par Feedzai, déjà anonymisées ; aucune donnée client réelle |
| Taux de fraude | 1,103 % (mesuré) |
| Valeurs absentes | codées `-1` ; traitées comme une modalité à part (voir `docs/m1/resultats_eda_gates.md`) |

## Découpage temporel (mesuré, sans fuite)

| Split | Mois | Lignes | Fraudes | Taux |
|---|---|---|---|---|
| Entraînement | 0 à 5 | 794 989 | 8 151 | 1,025 % |
| Validation (seuil à 5 % de faux positifs) | 6 | 108 168 | 1 450 | 1,341 % |
| Test (une seule utilisation) | 7 | 96 843 | 1 428 | 1,475 % |

Les générateurs (M2) n'apprennent que sur le mois 0 à 5. Chaque jeu synthétique passe les quality gates de M1 avant usage.

## Jeux d'évaluation versionnés

| Fichier | Contenu | Usage |
|---|---|---|
| `tests/cases_30.json` | 30 cas gelés (courants, difficiles, pièges) | benchmark J2, B0 / B1 / V2 |
| `tests/cases_extended.json` | cas réels tirés du mois 7, graine fixée | benchmark J2 sur alertes réelles |
| `tests/cases_demo.json` | cas de démonstration | console et API |
| `tests/agent_conversations.json` | conversations de l'agent à outils | tests de l'agent |

## Sorties conservées

`experiments/j1/` (résultats diffusion et baselines, 5 graines), `experiments/llm_benchmark*.csv` et `experiments/llm_summary.csv` (benchmark J2, appel par appel), `experiments/m3/preuves/` (charge, panne, alerte), `experiments/agent_*.csv` (agent).

## Reproduire

1. Télécharger `Base.csv` depuis Kaggle et le placer dans `data/raw/`.
2. Vérifier l'empreinte : `sha256sum data/raw/Base.csv`.
3. `python scripts/prepare_data.py` (crée `Base.parquet`).
