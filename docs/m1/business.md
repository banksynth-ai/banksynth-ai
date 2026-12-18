# Chiffrage business final — BankSynth AI (M1)

Source : dossier BSA-DP-003 v3.0, sections 11 à 13. Les calculs ont été **refaits** à partir des entrées du dossier ; les écarts sont signalés.

Légende : **mesuré** (expérience) · **calculé** (formule sur des mesures) · **estimé** · **hypothèse** (à justifier).

## 1. Ce qui est mesuré

| Grandeur | Valeur | Statut | Source |
|---|---|---|---|
| Alertes sur le mois 6 au seuil 5 % FPR | 6 090 | mesuré | Expérience LightGBM, mois 6 |
| Part de vraies fraudes parmi les alertes | 12,5 % | mesuré | Idem |
| Faux positifs (taux) | 5 % | mesuré (seuil) | Idem |
| Ratio FPR par âge aujourd'hui | 3,6 % / 11,0 % = 0,33 | mesuré | Analyse d'équité |
| Tests unitaires du vérificateur | 14 / 14 | mesuré | CI |
| Coût VPS prévu | 23,95 € TTC / mois × 2 mois = 47,90 € | facture / devis 20/11/2026 | Devis |

## 2. Volumes annuels (calculés)

- Alertes par an : 6 090 × 12 = **73 080** (calculé, suppose un mois type).
- Fraudes par an : 107 760 demandes × 1,1 % × 12 ≈ **14 220** (hypothèse 1,1 % à vérifier ; le dossier écrit 14 224).

## 3. Gain annuel, scénario central

| Poste | Calcul | Montant | Statut |
|---|---|---|---|
| Temps analyste gagné | 73 080 × 3 min ÷ 60 × 45 €/h | 164 430 € | calculé ; 3 min = **hypothèse** |
| Relecture des explications | − 73 080 × 0,5 min ÷ 60 × 45 €/h | − 27 405 € | calculé ; 0,5 min = **hypothèse** |
| Fraudes supplémentaires évitées | 14 224 × 2 pts × 500 € | + 142 240 € (dossier : 142 244 €) | calculé ; +2 pts et 500 € = **hypothèse** |
| **Gain net opérationnel** | | **279 269 €** (dossier) | calculé |

**Écart à corriger** : 14 224 × 0,02 × 500 = 142 240 €, pas 142 244 €. Le total recalculé est 279 265 €. Le dossier garde 279 269 € ; l'écart de 4 € n'affecte pas la conclusion, mais le chiffre doit être corrigé dans le rapport.

## 4. Coût année 1 (hypothèses)

- Mise en place : **120 000 €** (équipe projet 85 k€, intégration SI et sécurité 20 k€, validation modèle et conformité 15 k€).
- Exploitation : **40 000 € / an** (maintenance et réentraînement 18 k€, MLOps et monitoring 8 k€, supervision et conformité 6 k€, infrastructure de calcul 8 k€, serveurs LLM VPS 0,3 k€).
- Total année 1 : 160 000 € — **hypothèse**, à justifier par devis ou grille de salaires.

## 5. ROI et délai de retour (calculés)

- ROI année 1 = (gain net − coût année 1) ÷ coût année 1 = (279 269 − 160 000) ÷ 160 000 = **+74,5 %**, présenté comme **+75 %** dans le dossier (arrondi). Avec le total corrigé : (279 265 − 160 000) ÷ 160 000 = 74,5 %.
- Délai de retour = 120 000 ÷ (279 269 − 40 000) × 12 = **6,0 mois**.

## 6. Scénarios

| Scénario | Hypothèses changées | Gain net / an | Coût année 1 | ROI |
|---|---|---|---|---|
| Pessimiste | 2 min gagnées, 1 min relecture, +0,5 pt rappel, 300 € / fraude, coûts plus élevés | 76 147 € | 210 000 € | (76 147 − 210 000) ÷ 210 000 = **−63,7 %** (dossier : −64 %) |
| Central | voir section 3 | 279 269 € | 160 000 € | **+74,5 %** (dossier : +75 %) |
| Optimiste | 4 min, 0,5 min, +3 pts, 800 € / fraude, coûts plus faibles | 533 220 € | 130 000 € | (533 220 − 130 000) ÷ 130 000 = **+310 %** |

Le gain de rappel (0,5 à 3 pts) et la perte moyenne par fraude (300 à 800 €) dominent le résultat. C'est H1 qui décide si le business case tient. **Les minutes gagnées par alerte doivent être mesurées** avec les analystes, ou par un test chronométré : c'est la première hypothèse à remplacer.

## 7. Coût du calcul et LLM

| Élément | Valeur | Statut |
|---|---|---|
| Tokens par appel | 600 entrée, 200 sortie | hypothèse de l'équipe |
| Évaluation EF-20 (400 appels) | 240 000 + 80 000 tokens | calculé |
| Coût complet par appel (VPS) | 23,95 € ÷ 400 = 0,06 € | calculé |
| Même évaluation, API Mistral Small | ≈ 0,05 $ (0,10 $ / M entrée, 0,30 $ / M sortie) | calculé ; prix à revérifier |
| Même évaluation, API Mistral Large 3 | ≈ 0,24 $ (0,50 $ / M entrée, 1,50 $ / M sortie) | calculé ; prix relevé le 11/12/2026 |
| Coût à l'échelle (≈ 88 000 appels / an) | VPS : 287 € / an ; Small : 11 $ ; Large 3 : 53 $ | calculé |

**Seuil de rentabilité du VPS : ≈ 231 517 appels / mois** (calculé). Un appel coûte 600 × 0,10 $ / M + 200 × 0,30 $ / M = 0,00012 $, et 23,95 € × 1,16 = 27,78 $. Le dossier est donc juste ; l'autre valeur (≈ 222 240) venait de 0,048 $ arrondi à 0,05 $. Avec les tokens mesurés par M4 (761 + 340), le seuil descend à ≈ 156 000 appels / mois. Le projet en est loin (≈ 88 000 par **an**).

## 8. Énergie (CodeCarbon)

- Calcul local POC : 40 h × 45 W = 1,8 kWh, soit ≈ 0,36 € d'électricité (0,2001 €/kWh) et ≈ 35 g CO₂e (intensité 19,6 g/kWh, RTE 2025). Statut : **estimé**, puis mesuré avec CodeCarbon sur le portable.
- Énergie du VPS : **non disponible** (OVHcloud ne publie pas la consommation par instance). Ne pas l'inventer.

## 9. Ce qui doit être corrigé dans le dossier ou le rapport

1. Fraudes supplémentaires : 142 240 € (pas 142 244 €). Total 279 265 €.
2. Seuil de rentabilité du VPS : 231 517 est exact (voir section 7), rien à corriger.
3. Pessimiste : −63,7 % arrondi en −64 %, OK ; le dossier doit l'écrire.
4. Toute hypothèse du tableau de chiffres doit porter son statut (règle « Définition de terminé », section 04).

## 10. Mise à jour avec les mesures de l'équipe (17/12/2026, recalculée, à relire par M1)

| Grandeur | Valeur ci-dessus | Valeur mesurée ou recalculée | Source |
|---|---|---|---|
| Rappel à 5 % FPR, mois 6 | ≈ 64 % (calculé) | **52,9 %** (mesuré, 5 graines) ; 51,9 % sur le mois 7 | `experiments/m3/resume.csv` |
| Taux de fraude du mois 6 | 1,1 % (hypothèse) | **1,34 %** (mesuré) | `docs/m1/resultats_eda_gates.md` |
| Fraudes par an | 14 220 | **≈ 16 540** (calculé : 11 029 fraudes ÷ 8 mois × 12) | idem |
| Gain de rappel dû aux fraudes synthétiques | +2 pts (hypothèse H1) | **0** : H1 rejetée, −0,13 pt ± 1,26 (mesuré) | `experiments/j1/summary.md` |
| Alertes avec explication vérifiée | 100 % | **83,3 %** (mesuré) | `experiments/llm_summary.csv` |
| Gain net par an | 279 265 € | **114 142 €** (calculé) | `reports/annexes/RAPPORT_DETAILLE.md`, section 7 |
| ROI année 1 | +74,5 % | **−28,7 %** (calculé) | idem |
| ROI sur 3 ans | +249 % | **+42,7 %** (calculé) | idem |

Le nombre de fraudes par an ne change plus le ROI, puisque le gain de rappel mesuré est nul. Le point à
mesurer en pilote est le temps gagné par alerte : il faut 4 minutes pour rentabiliser la première année.

**Les trois scénarios avec les mesures** (calculé : gain de rappel 0, 83,3 % d'alertes avec explication vérifiée, autres hypothèses inchangées) :

| Scénario | Gain net / an | Coût année 1 | ROI année 1 |
|---|---|---|---|
| Pessimiste | 45 657 € | 210 000 € | **−78,3 %** |
| Central | 114 142 € | 160 000 € | **−28,7 %** |
| Optimiste | 159 799 € | 130 000 € | **+22,9 %** |

Seul le scénario optimiste (4 min gagnées, coûts plus faibles) est rentable la première année.
