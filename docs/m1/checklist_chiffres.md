# Liste de contrôle des chiffres — M1 (sprint 4)

Règle du dossier (section 04, « terminé ») : **aucun chiffre sans statut**. Chaque chiffre des rapports et des slides doit porter : **mesuré**, **calculé**, **estimé** ou **hypothèse**. Aucun résultat de LLM simulé n'est présenté comme une mesure.

Statut de la vérification : ✅ vérifié (recalculé) · ⚠️ écart à corriger · ⏳ en attente de données.

## 1. Données et EDA

| Chiffre | Valeur | Statut | Vérification |
|---|---|---|---|
| Taux de fraude global | 1,103 % | mesuré ✅ (EDA du 17/12) |
| Alertes au seuil 5 % FPR, mois 6 | 6 090 | mesuré | ✅ 6 105 avec le modèle de l'API (M3) |
| Part de vraies fraudes parmi les alertes | 12,5 % | mesuré | ✅ 12,6 % avec le modèle de l'API (M3) |
| Demandes par mois (mois 6) | 108 168 | mesuré ✅ (le dossier écrit ≈ 107 760) |
| Rappel à 5 % FPR (mois 6) | **52,9 %** | mesuré (M3, 5 graines) | ⚠️ remplace ≈ 64 %, calculé avec un taux de fraude de 1,1 % au lieu de 1,34 % |
| Découpage | mois 0-5 / 6 / 7 | décision ✅ (lignes et taux mesurés) |

## 2. Qualité des jeux synthétiques (M1)

| Chiffre | Valeur | Statut | Vérification |
|---|---|---|---|
| Seuil de réalisme (AUC) | ≤ 0,65 | décision | ✅ code `gates.py` |
| Seuil de fidélité | ≤ 1,5 × écart réel ↔ réel | décision | ✅ code |
| Seuil d'équité (ratio FPR) | ≥ 0,33 | décision | ✅ 3,6 % / 11,0 % = 0,327 ≈ 0,33 (mesuré) |
| Tests unitaires du vérificateur | 14 / 14 | mesuré | ✅ CI |
| Tests des quality gates | 9 / 9 | mesuré | ✅ `pytest tests/test_gates.py` sur données factices |

## 3. Business case

| Chiffre | Valeur dans le dossier | Vérification | Statut |
|---|---|---|---|
| Temps analyste gagné | 164 430 € | ✅ 73 080 × 3 ÷ 60 × 45 | calculé ; 3 min = hypothèse |
| Relecture | − 27 405 € | ✅ | calculé ; 0,5 min = hypothèse |
| Fraudes évitées | + 142 244 € | ⚠️ 14 224 × 0,02 × 500 = **142 240 €** | calculé ; hypothèse |
| Gain net | 279 269 € | ⚠️ recalculé **279 265 €** | calculé |
| Coût année 1 | 160 000 € | ✅ 120 k + 40 k | hypothèse |
| ROI central | +75 % | ⚠️ +74,5 % supposait H1 vraie ; avec les mesures : **−28,7 %** (`business.md`, section 10) | calculé |
| Délai de retour | 6 mois | ✅ 6,0 mois ; avec les mesures : **19,4 mois** | calculé |
| ROI pessimiste | −64 % | ✅ −63,7 % ; avec les mesures : **−78,3 %** | calculé |
| ROI optimiste | +310 % | ✅ ; avec les mesures : **+22,9 %** | calculé |

## 4. Coûts et énergie

| Chiffre | Valeur | Vérification | Statut |
|---|---|---|---|
| VPS, 2 mois | 47,90 € | ✅ 23,95 × 2 | facture / devis |
| Électricité, 40 h | 0,36 € | ✅ 1,8 kWh × 0,2001 | estimé, puis mesuré (CodeCarbon) |
| Total décaissé | 48,26 € | ✅ 47,90 + 0,36 | calculé |
| Coût VPS par appel (EF-20) | 0,06 € | ✅ 23,95 ÷ 400 | calculé |
| Coût VPS à l'échelle, par an | 287 € | ✅ 23,95 × 12 | calculé |
| Seuil de rentabilité du VPS | ≈ 231 517 appels / mois | ✅ 27,78 $ ÷ 0,00012 $ par appel ; ≈ 156 000 avec les tokens mesurés | calculé |
| Temps d'équipe valorisé | 10 800 € | ✅ 4 × 4 × 15 × 45 | hypothèse |
| CO₂e du calcul local | ≈ 35 g | ✅ 1,8 × 19,6 | estimé |
| Énergie du VPS | non disponible | — | ne pas inventer |

## 5. Continuité

| Chiffre | Valeur | Vérification | Statut |
|---|---|---|---|
| Coût d'une heure, tout accepter | ≈ 812 € | ✅ 147,6 × 1,1 % × 500 ; ≈ 944 € avec les volumes mesurés | hypothèse |
| Coût d'une heure, tout bloquer | ≈ 8 760 € | ✅ 147,6 × 98,9 % × 20 % × 300 ; ≈ 10 161 € avec les volumes mesurés | hypothèse |
| Coût d'une heure, mode dégradé | ≈ 435 € | ✅ 325 + 111 ; ≈ 643 € avec les règles de secours mesurées | hypothèse |
| Bascule du détecteur | < 1 min | — | objectif |

## 6. À corriger avant le rendu

1. Fraudes évitées : 142 240 € (pas 142 244 €) ; gain net 279 265 €.
2. Rapport et slides : citer les ROI **avec les mesures** (`business.md`, section 10), pas ceux du dossier.
3. Les minutes gagnées, la perte par fraude et les coûts de projet restent des hypothèses : l'écrire à côté.
4. Dans les slides, ne reprendre que les chiffres de ce tableau, avec leur statut affiché à côté.
