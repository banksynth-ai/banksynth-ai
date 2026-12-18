# Note de cadrage — BankSynth AI (M1)

Responsable : M1 (données, qualité, business). Source : dossier BSA-DP-003 v3.0, sections 02, 03, 04, 10.

Légende des statuts : **mesuré** (issu d'une expérience), **calculé** (formule appliquée à des mesures), **estimé** (ordre de grandeur), **hypothèse** (à justifier).

## 1. Problème métier

- La fraude à l'ouverture de compte représente **1,10 %** des demandes (**mesuré** ; 1,34 % au mois 6, 1,47 % au mois 7).
- Sur le mois 6, LightGBM au seuil de 5 % de faux positifs produit **6 090 alertes**, dont **12,5 %** de vraies fraudes (**mesuré**).
- Demandes du mois 6 : **108 168** (**mesuré** ; le dossier écrivait ≈ 107 760).
- Rappel : **52,9 %** des fraudes du mois 6 et **51,9 %** du mois 7 (**mesuré**, 5 graines ; les 64 % du dossier supposaient trop peu de fraudes).

## 2. Processus actuel (AS IS)

| Étape | Acteur / outil | Volume, durée | Point de friction |
|---|---|---|---|
| 1. Demande en ligne | Client, site web | 108 168 au mois 6 (mesuré) | — |
| 2. Score de risque | LightGBM, seuil 5 % FPR | temps réel | Classe rare : rappel limité |
| 3. File d'alertes | Outil de gestion des cas | 6 090 / mois (mesuré) | 87,5 % de fausses alertes (mesuré) |
| 4. Analyse de l'alerte | Analyste, plusieurs écrans | ≈ 10 min / alerte (**hypothèse**, à chronométrer) | Le score seul n'explique rien |
| 5. Décision et archivage | Analyste | — | Contrôle humain obligatoire |

## 3. Processus cible (TO BE)

- **Entraînement** : données réelles + fraudes synthétiques ayant passé les quality gates ; rapport de gates archivé par jeu.
- **Analyse d'une alerte** : explication en français du top-5 SHAP, vérifiée par un vérificateur déterministe (abstention en cas de doute).
- **Décision** : inchangée, l'analyste décide. Aucun langage de décision dans la sortie du LLM.
- **Audit** : chaque alerte, explication et appel LLM est enregistré (modèle, latence, tokens, statut, motif de rejet).

## 4. Alternatives étudiées

| Approche | Ce qu'elle apporte | Limite | Décision |
|---|---|---|---|
| Statu quo | Aucun coût | Rappel limité, analyse longue | Référence |
| Règles métier | Simples, explicables | Contournables | Gardées en secours et en `precheck()` |
| ML seul (LightGBM) | Score de risque | Classe rare mal apprise ; score non expliqué | Baseline E1 |
| Rééquilibrage classique | SMOTE, pondération | Interpolation locale | Baselines E1, E2 |
| Gen AI : diffusion + LLM | Nouvelles fraudes ; explications rédigées | Qualité à prouver, coût, risques | Candidat, testé contre les baselines |

## 5. Scénarios ROI (année 1)

Trois scénarios, détaillés dans `docs/m1/business.md`.

| Scénario | Ce qui change | Gain net / an | Coût année 1 | ROI |
|---|---|---|---|---|
| Pessimiste | 2 min gagnées, 1 min de relecture, +0,5 pt de rappel, 300 € / fraude | 76 147 € | 210 000 € | −64 % |
| Central | 3 min, 0,5 min, +2 pts, 500 € / fraude | 279 265 € (dossier : 279 269 €) | 160 000 € | +74,5 % (dossier : +75 %) |
| Optimiste | 4 min, 0,5 min, +3 pts, 800 € / fraude | 533 220 € | 130 000 € | +310 % |

Ces ROI sont ceux du dossier, avant les expériences. **Avec les mesures (H1 rejetée, 83,3 % d'explications vérifiées) : −78,3 %, −28,7 % et +22,9 %** (calculé, `business.md`, section 10).

## 6. Hypothèses testées et critères d'abandon

Fixés **avant** les résultats (dossier, section 03).

| Hypothèse | Énoncé | Critère de succès | Critère d'abandon |
|---|---|---|---|
| H1 · valeur (J1) | Ajouter des fraudes TabDDPM améliore le rappel à 5 % FPR face à la pondération des classes, sur le mois 7 | Gain ≥ 2 pts, supérieur à l'écart-type sur 5 graines | Si TabDDPM ne bat pas la pondération : on le dit, c'est un résultat valable |
| H2 · exploitation (J2) | Sur les 10 cas gelés, la cascade A → B avec vérificateur augmente le taux de conformité d'au moins 20 pts par rapport à mono-A | p95 < 15 s par cas ; aucun cas critique (T07, T09, T10) dégradé ; confirmé sur le jeu étendu | Si la cascade ne gagne pas 20 pts, ou dégrade un cas critique : retour à mono-A |

**Résultats** : H1 rejetée (−0,13 pt ± 1,26) ; H2 rejetée malgré +40 pts de conformité, car la latence et les cas critiques ne respectent pas la règle. Détail dans `reports/annexes/RAPPORT_DETAILLE.md`.

## 7. Périmètre

- **Dans** : génération TabDDPM, comparaison à quatre baselines, quality gates, détecteur LightGBM et analyse d'équité, cascade vérifiée, POC.
- **Hors** : connexion à un système bancaire réel, blocage ou acceptation automatique d'un compte, données clients réelles, appel à une API LLM externe.

## 8. Risques principaux (détail dans `docs/m1/continuite.md`)

- **R1** : TabDDPM n'améliore pas la détection (mitigation : quatre baselines, résultat négatif documenté).
- **R2** : mémorisation de lignes réelles (mitigation : DCR, zéro copie exacte).
- **R7** : biais d'âge du détecteur (ratio FPR 0,33, seuil usuel 0,8, suivi).

## 9. Données

- Principal : Bank Account Fraud (BAF), variante Base, licence CC BY-NC-SA 4.0. Non versé dans Git (`data/raw/`).
- Découpage : entraînement mois 0-5, validation mois 6, test mois 7 (une seule utilisation).
- Pas de donnée personnelle réelle dans le POC (RGPD).

## 10. Ce qui reste à faire pour clore cette note

- Taux de fraude et découpage : confirmés (`resultats_eda_gates.md`).
- Chronométrer le temps d'analyse par alerte (remplace l'hypothèse de 10 min).
