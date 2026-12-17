# Reste à faire — M1 et ce qu'il faut des autres membres

## Ce que l'équipe doit fournir

| # | Élément | Qui | Pourquoi | Débloque |
|---|---|---|---|---|
| 1 | `Base.csv` du jeu BAF (Kaggle, Feedzai, CC BY-NC-SA 4.0) dans `data/raw/` | M1 ou M2 (accès Kaggle) | Aucun calcul sur données réelles n'est possible sans lui (sandbox sans accès à Kaggle ni Hugging Face) | EDA (tâche 1), calibration des gates, jeu de 30 cas |
| 2 | Alertes LightGBM du mois 6 (seuil 5 % FPR) et modèle entraîné sur mois 0–5 | M3 | Source des cas réels du jeu de 30 cas | Tâche 4 (`tests/cases_extended.json`) |
| 3 | Rappel à 5 % FPR, avec et sans synthétique, par graine | M2 | Entrée de la jauge utilité | Gate utilité |
| 4 | Ratio FPR par tranche d'âge | M3 | Entrée de la jauge équité | Gate équité |
| 5 | Prix exact retenu pour l'API / le VPS (taux de change, grille) | M4 / business | Recalcul du seuil de rentabilité (231 517 vs ≈ 222 240) | `business.md` |
| 6 | Base du coût « tout bloquer » (demandes légitimes par heure) | M4 | 8 760 € vs 8 880 € | `continuite.md` |
| 7 | Validation de la demande : merger `m1-docs` après revue | Anas (ou relecteur désigné) | Règle d'équipe : tout passe par PR | Intégration |

## Ce que M1 fait seul (fait dans `m1-docs`)
- Gates utilité, équité, découpage calibration : code et tests (9/9).
- Script `scripts/validate_synthetic.py` : prêt, à lancer quand les entrées 1, 3, 4 existent.
- Notebook `notebooks/01_eda.py` : écrit, à exécuter quand la donnée est là.
- Cadrage, business, continuité, règles des 30 cas, liste des chiffres avec statut.
- Chiffres corrigés : gain fraudes 142 240 €, gain net 279 265 €, ROI +74,5 %.

## Bloqué jusqu'à réception
- Exécution de l'EDA et des gates sur données réelles (1).
- Jeu de 30 cas réels (1 + 2) : `tests/cases_30.json` reste une démo et ne doit pas servir de test.
- Test du mode dégradé en démo (dossier, tâche 6).
- Chiffres 5 et 6 ci-dessus.
