# Résultats mesurés — EDA et contrôle des gates (M1)

Exécuté le 17/12/2026 sur `Base.csv` (BAF Base, 1 000 000 lignes, 32 colonnes, Kaggle, `sgpjesus/bank-account-fraud-dataset-neurips-2022`). Pandas 2.3.3 (requis < 3).

## 1. Taux de fraude par mois (mesuré)

| Mois | Lignes | Fraudes | Taux (%) | Rôle |
|---|---|---|---|---|
| 0 | 132 440 | 1 500 | 1,133 | entraînement |
| 1 | 127 620 | 1 198 | 0,939 | entraînement |
| 2 | 136 979 | 1 198 | 0,875 | entraînement |
| 3 | 150 936 | 1 392 | 0,922 | entraînement |
| 4 | 127 691 | 1 452 | 1,137 | entraînement |
| 5 | 119 323 | 1 411 | 1,183 | entraînement |
| 6 | 108 168 | 1 450 | 1,341 | validation (seuil 5 % FPR) |
| 7 | 96 843 | 1 428 | 1,475 | test (une seule utilisation) |

- Taux global : **1,103 %** (hypothèse du dossier 1,1 % : confirmée).
- Le taux monte nettement sur les mois 6 et 7 : la dérive est visible dès les données brutes.
- Demandes par mois : 108 168 au mois 6 (le dossier écrit ≈ 107 760 : écart de 0,4 %, à corriger dans le rapport).

## 2. Découpage (mesuré)

| Split | Lignes | Fraudes | Taux (%) |
|---|---|---|---|
| train (0–5) | 794 989 | 8 151 | 1,025 |
| valid (6) | 108 168 | 1 450 | 1,341 |
| test (7) | 96 843 | 1 428 | 1,475 |

## 3. Valeurs spéciales (mesuré)

Des codes négatifs (-1) désignent une valeur absente sur certaines variables. Parts importantes :
- `prev_address_months_count` : 71,3 %
- `intended_balcon_amount` : 74,3 %
- `bank_months_count` : 25,4 %
- `credit_risk_score` : 1,4 %

À traiter comme une modalité à part (pas comme une valeur numérique) dans le modèle et dans les gates de validité.

## 4. Contrôle des gates sur données réelles (mesuré, NON un jeu synthétique)

On a passé le mois 7 comme « jeu synthétique » contre les mois 0–5 (référence) et le mois 6 (validation).

| Gate | Valeur | Seuil | Résultat |
|---|---|---|---|
| validité | 100 % | = 100 % | passe |
| fidélité | 0,323 | ≤ 1,5 × 0,225 = 0,337 | passe |
| réalisme (AUC) | **0,966** | ≤ 0,65 | **échoue** |
| diversité | 0 doublon | < 1 % | passe |
| confidentialité (DCR) | 1,82 (réel-réel 1,59) | ≥ réel-réel, 0 copie | passe |

**Lecture :** le réalisme échoue parce que le mois 7 est différent des mois 0–5 : un classifieur les sépare à AUC 0,97. C'est la dérive temporelle du jeu (cohérente avec la hausse du taux). Le gate fonctionne : un vrai jeu tiré d'une autre période est rejeté. Conséquence pour le rapport : un jeu synthétique entraîné sur les mois 0–5 doit être comparé aux mois 0–5 (c'est ce que fait le gate). Ce contrôle ne donne aucun verdict sur un jeu synthétique.

## 5. Points à décider en équipe

1. Le seuil réalisme 0,65 est-il pertinent quand la période de référence dérive ? (proposition : comparer aussi au mois 6, et documenter.)
2. Les codes -1 : les traiter comme catégorie dans `schema_baf.py` (M3/M2 concernés).
