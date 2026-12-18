# BankSynth AI — Rapport final

**Fraudes synthétiques par diffusion tabulaire et assistant multi-LLM vérifié pour expliquer les alertes de fraude à l'ouverture de compte**

ECE Paris · MSc2 Intelligence Artificielle · Projet fil rouge 2026
Modules : *Generative AI & Diffusion Models* (jalon J1) · *Multi-LLM Architectures & Eco-Responsible AI* (jalon J2)

| | |
|---|---|
| Groupe | Mohamed Cherif Abdou (M1) · Théo Benguigui (M2) · Anass Abarkane (M3) · Malek Khelil (M4) |
| Dépôt | https://github.com/banksynth-ai/banksynth-ai |
| Données | Bank Account Fraud (BAF), variante Base, Feedzai, NeurIPS 2022, licence CC BY-NC-SA 4.0 |
| Date | 17 décembre 2026 |

> **Convention.** Chaque chiffre porte un statut : **mesuré** (sortie d'une expérience versionnée dans le dépôt), **calculé** (formule appliquée à des mesures), **estimé** (outil d'estimation, p. ex. CodeCarbon sans compteur matériel) ou **hypothèse** (valeur métier à confirmer). Les règles de décision ont été écrites avant les résultats. Un résultat négatif mesuré vaut mieux qu'un résultat positif non démontré.

## Sommaire

1. Synthèse
2. Problème, enjeux et hypothèses
3. Données et protocole commun
4. Jalon J1 — IA générative et diffusion
5. Jalon J2 — architecture multi-LLM et Green AI
6. Industrialisation : architecture, tests, monitoring, résilience
7. Valeur métier, business case et ROI
8. Coûts et impact environnemental
9. Limites et menaces à la validité
10. Contributions de chaque membre
11. Reproduire les résultats
Annexes : références, fichiers de preuve

---

## 1. Synthèse

La fraude à l'ouverture de compte est rare : 1,1 % des demandes de BAF (**mesuré**). Au seuil d'exploitation de 5 % de faux positifs, le détecteur LightGBM produit 6 090 alertes sur un mois, dont seulement 12,5 % de vraies fraudes (**mesuré**). Le projet teste deux usages de l'IA générative, chacun avec une hypothèse et une règle de décision fixées à l'avance :

- **J1 — données synthétiques.** Des fraudes générées par diffusion (TabDDPM) ou par d'autres générateurs (Gaussian Copula, CTGAN, TVAE) améliorent-elles le détecteur plus que les méthodes simples (pondération des classes, SMOTE-NC) ? **Non (H1 rejetée).** Notre TabDDPM est de loin le meilleur générateur. Il passe les gates de fidélité, de réalisme et de confidentialité, sans aucune copie de client réel, et un détecteur entraîné sur ses seules fraudes synthétiques garde 83 % de la PR-AUC obtenue avec les fraudes réelles. Mais ajouter ces fraudes au train n'améliore pas la détection : sur 5 graines, la PR-AUC est statistiquement indiscernable de la meilleure baseline (gain −0,004, IC 95 % [−0,007 ; +0,002]) et le rappel à 5 % FPR est plus bas (51,8 % contre 54,9 %). Aucun générateur, ni aucune méthode de rééquilibrage, ne bat le détecteur entraîné sans rééquilibrage (**mesuré**).
- **J2 — explication des alertes.** Une cascade de deux LLM locaux (Qwen2.5 1.5B puis Mistral 7B), encadrée par des règles et un vérificateur déterministe, explique-t-elle les alertes plus fidèlement qu'un modèle seul ? La cascade atteint **83,3 %** d'explications conformes contre **43,3 %** pour Qwen seul (**mesuré**, 30 cas × 3 passages) et n'affiche **jamais** une réponse rejetée, contre 38 pour Qwen seul. **H2 est pourtant rejetée** par sa propre règle : p95 de 50 s (cible < 15 s) et 6 échecs sur 27 passages critiques, deux cas d'injection où la cascade s'abstient.

**Ce que nous recommandons.** Ne pas mettre la génération synthétique dans la chaîne d'entraînement du détecteur : elle coûte du calcul pour un gain nul. La réserver à ce qu'elle fait bien, c'est-à-dire fournir des jeux de développement et de test partageables, plus fidèles et moins risqués que les données réelles. La valeur métier repose sur l'assistant d'explication (J2), dont le ROI dépend du temps d'analyse réellement gagné, à mesurer en pilote. Le système est **GO sous conditions** pour un pilote interne (décision M3, `docs/readiness.md`). Trois conditions : explication calculée en arrière-plan dès la création de l'alerte, authentification de l'API avant toute ouverture réseau, et traitement documenté du biais d'âge du détecteur (ratio de FPR 0,33).

---

## 2. Problème, enjeux et hypothèses

### 2.1 Problème métier

| Étape (AS IS) | Volume | Friction | Statut |
|---|---|---|---|
| Demandes d'ouverture de compte | ≈ 107 760 / mois | — | calculé |
| Alertes LightGBM au seuil de 5 % FPR | 6 090 / mois | 87,5 % de fausses alertes | mesuré |
| Analyse d'une alerte | ≈ 10 min | le score seul n'explique rien | hypothèse |
| Décision | analyste | contrôle humain obligatoire | — |

Deux enjeux en découlent. Le premier est **technique** : la classe rare est mal apprise et le rappel plafonne autour de 52-55 % à 5 % de FPR. Le second est **opérationnel** : chaque alerte coûte du temps d'analyste, et 87,5 % sont des fausses alertes. L'IA générative peut agir sur les deux : produire de nouvelles fraudes pour mieux entraîner le détecteur (J1), et rédiger une explication lisible de chaque alerte (J2). Les deux usages comportent des risques propres : mémorisation de clients réels, explications inventées, décisions automatisées. Ils doivent donc être mesurés contre des alternatives simples.

### 2.2 Alternatives étudiées (note de cadrage M1)

| Approche | Apport | Limite | Rôle dans le projet |
|---|---|---|---|
| Statu quo / règles métier | simple, explicable | contournable | repli en mode dégradé et `precheck()` |
| LightGBM seul | score de risque rapide | classe rare, score non expliqué | baseline E1a |
| Rééquilibrage (pondération, SMOTE-NC) | aucun modèle génératif | interpolation locale | baselines E1b, E2 |
| IA générative (diffusion + LLM) | nouvelles fraudes, explications | qualité à prouver, coût, risques | candidat testé contre les baselines |

### 2.3 Hypothèses et règles de décision (fixées avant les résultats)

| | Énoncé | Critère de succès | Source |
|---|---|---|---|
| **H1** (J1) | Ajouter des fraudes TabDDPM améliore le rappel à 5 % FPR de LightGBM face à la pondération des classes, sur le mois 7 | gain ≥ +2 pts et > écart-type sur 5 graines, jeu accepté par toutes les quality gates | dossier v3 §01, §10 |
| **H1** (règle statistique) | Un générateur bat la **meilleure** baseline (E1a, E1b, E2) en PR-AUC | gain moyen > 0, IC 95 % (bootstrap apparié) excluant 0, gain positif sur ≥ 4 graines sur 5 | cahier des charges §12.5 |
| **H2** (J2) | La cascade A → B avec vérificateur gagne ≥ 20 pts de conformité sur mono-A | p95 < 15 s, aucun cas critique dégradé | dossier v3 §01, `configs/explain.yaml` |

---

## 3. Données et protocole commun

**Données.** BAF Base : 1 000 000 de demandes sur 8 mois, 30 variables (dont âge, revenu, statut d'emploi, similarité nom/e-mail, vélocités), cible `fraud_bool`. Taux de fraude par mois de 0,88 % à 1,47 %, en hausse sur les mois 6-7 (**mesuré**, EDA M1). BAF est lui-même un jeu synthétique produit par Feedzai avec un GAN : nos conclusions devront être confirmées sur des données réelles (§9).

**Découpage temporel (anti-fuite).**

| Partition | Mois | Lignes | Fraudes | Usage |
|---|---|---|---|---|
| Entraînement | 0-5 | 794 989 | 8 151 | détecteur ; **générateurs entraînés sur ces 8 151 fraudes uniquement** |
| Validation | 6 | 108 168 | 1 450 | seuil à 5 % FPR, choix des hyperparamètres et du ratio, calibration des gates, alertes J2 |
| Test | 7 | 96 843 | 1 428 | évaluation finale, lue une seule fois par exécution |

Un test automatique (`tests/test_split.py`) échoue si une ligne apparaît dans deux partitions.

**Détecteur commun (M3).** LightGBM 4.7 (700 arbres, learning rate 0,02, 31 feuilles, `min_child_samples` 100, sous-échantillonnage 0,8), hyperparamètres choisis sur le mois 6 puis **figés pour toutes les stratégies** : aucune stratégie ne bénéficie d'un réglage supplémentaire (cahier des charges §12.3). Le seuil est fixé sur le mois 6 pour 5 % de FPR, puis appliqué tel quel au mois 7. **Métrique principale** : PR-AUC, adaptée au déséquilibre. **Métrique métier** : rappel à 5 % de FPR. **Équité** : rapport des FPR entre moins de 50 ans et 50 ans et plus (égalité prédictive, comme dans l'article BAF).

---

## 4. Jalon J1 — IA générative et diffusion (M2, avec les gates de M1 et le détecteur de M3)

### 4.1 Pourquoi ces modèles

| Famille | Modèle | Ce qu'il apprend | Pourquoi dans le benchmark |
|---|---|---|---|
| Interpolation | SMOTE-NC (imbalanced-learn) | segments entre fraudes voisines | baseline non générative standard |
| Statistique | Gaussian Copula (SDV 2.2) | marges + dépendances gaussiennes | générateur le plus simple |
| GAN | CTGAN (SDV, 300 époques) | générateur contre discriminateur, conditionnel aux catégories | famille vue au cours G02 |
| VAE | TVAE (SDV, 300 époques) | encodeur-décodeur, ELBO | famille vue au cours G02 |
| **Diffusion** | **TabDDPM, notre implémentation PyTorch** | **débruitage gaussien (numériques) + diffusion multinomiale (catégorielles)** | **candidat principal du J1** |

**TabDDPM, implémenté par nous** (`src/banksynth/synthetic/tabddpm.py`, d'après Kotelnikov et al., 2023). Les variables numériques sont transformées en loi normale par quantiles, ce qui absorbe les queues lourdes et les codes −1 (valeur absente) de BAF. Elles sont bruitées par un DDPM gaussien, $x_t=\sqrt{\bar\alpha_t}x_0+\sqrt{1-\bar\alpha_t}\varepsilon$, avec un schedule cosinus et T = 1 000. Les catégorielles suivent une **diffusion multinomiale** (Hoogeboom et al., 2021) : $q(x_t|x_0)=\mathrm{Cat}(\bar\alpha_t x_0+(1-\bar\alpha_t)/K)$. Un seul MLP (512-1024-1024-512, plongement du pas de temps) prédit le bruit des numériques et les logits de $x_0$ des catégorielles. La perte est la MSE sur le bruit plus la KL entre postérieurs vrai et prédit, moyennée sur les colonnes. Entraînement : 10 000 itérations, lots de 1 024, AdamW ; échantillonnage ancestral. Une variante plus simple, qui diffuse les catégories comme des vecteurs one-hot gaussiens, sert d'**ablation**.

**Diffusion « from scratch » sur deux variables** (`notebooks/02_q_sample_maison.ipynb`). Le bruitage direct `q_sample`, un débruiteur MLP et la perte $L_{simple}$ sont écrits à la main sur `name_email_similarity` et `credit_risk_score` des fraudes du train. La formule est vérifiée par test : moyenne $\sqrt{\bar\alpha_t}x_0$, variance $1-\bar\alpha_t$, équivalence avec l'application pas à pas. La distance de Wasserstein tranchée aux fraudes **jamais vues** du mois 6 vaut **0,122** pour le DDPM, contre **0,235** pour une gaussienne 2D et 0,168 pour un vrai échantillon du train. Le DDPM sort de l'intervalle [0, 1] de la similarité dans 1,7 % des cas, contre 11,2 % pour la gaussienne (**mesuré**). **Ablation** sur 3 graines (`scripts/run_toy_diffusion.py`, `experiments/j1/toy_diffusion.csv`) : le meilleur réglage est T = 200 avec le schedule cosinus (SWD 0,143 ± 0,003, contre 0,215 pour la gaussienne). T = 50 est plus instable (écart-type 0,03 à 0,05), et T = 1 000 n'améliore rien pour un échantillonnage 17 fois plus lent (2,0 s contre 0,12 s).

![Diffusion maison](../../assets/j1/toy_diffusion_process.png)

### 4.2 Contrôle qualité : quality gates de M1

Un jeu synthétique ne peut appuyer H1 que s'il passe **toutes** les gates officielles (module M1 `src/banksynth/synthetic/gates.py`, dossier §08). Seuils : validité 100 % ; fidélité ≤ 1,5 × l'écart réel ↔ réel ; réalisme (classifieur réel / synthétique) AUC ≤ 0,65 ; diversité < 1 % de doublons et toutes les catégories présentes ; confidentialité avec 0 copie exacte et DCR médiane ≥ DCR réel ↔ réel ; utilité avec un gain de rappel > écart-type entre graines ; équité avec un ratio de FPR ≥ 0,33. Les gates sont appliquées aux **fraudes**, la population que modélisent les générateurs : 8 151 lignes générées contre les fraudes des mois 0-5, calibration sur les fraudes du mois 6.

Mesures sur 5 graines (moyenne). « Réalisme » = AUC du classifieur de M1 (0,5 = indiscernable). « Fidélité » = écart de M1 (KS, Wasserstein normalisé, corrélations), à comparer à la limite 0,313. KS, TVD et C2ST LightGBM sont nos métriques descriptives (`quality.py`).

| Générateur | KS ↓ | TVD ↓ | C2ST LightGBM | **Fidélité M1** (≤ 0,313) | **Réalisme M1** (≤ 0,65) | Validité | Diversité | **Confidentialité** (DCR, 0 copie) | Temps d'entraînement | Statut |
|---|---|---|---|---|---|---|---|---|---|---|
| SMOTE-NC | 0,073 | 0,125 | 0,965 | 0,400 ✗ | 0,941 ✗ | 5/5 | 0/5 | 0/5 ✗ (DCR 0,88) | < 1 s | rejeté |
| Gaussian Copula | 0,140 | 0,006 | 0,995 | 0,505 ✗ | 0,993 ✗ | 5/5 | 1/5 | 5/5 | 3 s | rejeté |
| CTGAN | 0,151 | 0,086 | 0,986 | 0,369 ✗ | 0,980 ✗ | 5/5 | 5/5 | 5/5 | 240 s | rejeté |
| TVAE | 0,144 | 0,159 | 0,995 | 0,385 ✗ | 0,993 ✗ | 5/5 | 0/5 | 0/5 ✗ (DCR 0,75) | 73 s | rejeté |
| **TabDDPM** | **0,022** | **0,015** | **0,647** | **0,171 ✓** | **0,382 ✓** | 5/5 | 1/5 | **5/5** (DCR 0,99) | 254 s | rejeté (diversité, utilité, équité) |
| TabDDPM, catégories en one-hot gaussien (ablation) | 0,025 | 0,034 | 0,741 | 0,063 ✓ | 0,555 ✓ | 5/5 | 0/5 | 5/5 | 172 s | rejeté (diversité, utilité) |
| *Référence : fraudes réelles du mois 6* | 0,161 | 0,046 | 0,890 | 0,209 | 0,854 | — | — | — | — | — |

Tous les chiffres sont **mesurés** (`experiments/j1/quality.csv`, `gates_m1.csv`).

![Gates officielles](../../assets/j1/j1_quality.png)

**Lecture.** Les quatre baselines génératives sont trivialement détectables : AUC de 0,94 à 0,99 contre 0,65 autorisé. Seul TabDDPM produit des fraudes qu'un classifieur ne sépare pas des vraies (AUC 0,38), et il est même plus proche des fraudes du train que ne l'est le mois 6 réel (0,85). Ce n'est pas de la copie : zéro copie exacte et une DCR égale à celle de fraudes réelles jamais vues (ratio 0,99). La diffusion multinomiale des catégorielles apporte un gain net sur la version gaussienne : TVD 0,015 contre 0,034, et 15,6 modalités rares reproduites sur 18 contre 7. Un seul gate de qualité échoue, la diversité, pour des modalités quasi absentes du train (`payment_type=AE`, 1 fraude sur 8 151 ; `housing_status=BG`), que le modèle ne tire pas sur 8 151 lignes. Ce gate « toutes les catégories présentes » est trop strict pour des modalités à une occurrence ; une génération conditionnelle sur ces modalités le corrigerait.

### 4.3 Protocole expérimental

| Code | Données d'entraînement du détecteur |
|---|---|
| E1a | réel, sans rééquilibrage |
| E1b | réel, fraudes pondérées (`scale_pos_weight` = 96,5) |
| E2 | réel + fraudes SMOTE-NC |
| E3 | réel + fraudes générées (GC, CTGAN, TVAE, TabDDPM) |
| E4 | fraudes **générées uniquement** + demandes légitimes réelles (train on synthetic, test on real) |

Protocole en trois phases, conforme au cahier des charges :
- **phase A** : choix, sur la validation, du ratio de fraudes ajoutées (×0,5, ×1 ou ×2 les 8 151 fraudes réelles) ;
- **phase B** : 5 graines, chaque graine contrôlant à la fois le générateur et le détecteur ;
- **phase C** : une seule évaluation sur le test, avec IC à 95 % par bootstrap apparié sur le test (1 000 rééchantillonnages stratifiés, scores moyennés sur les graines).

Chaque générateur est entraîné **une fois par graine**, puis échantillonné pour tous les ratios : c'est le levier FinOps du TP05 (−45 % de temps mesuré sur Gaussian Copula).

### 4.4 Résultats

**Phase A.** Pour toutes les méthodes, le ratio retenu sur la validation est le plus petit (×0,5) : plus on ajoute de fraudes synthétiques, plus la PR-AUC de validation baisse (figure ci-dessous).

**Phase C, mois 7** (LightGBM de M3, 5 graines, moyenne ± écart-type, **mesuré**, `experiments/j1/runs.csv`) :

| Stratégie | Ratio | PR-AUC | Rappel à 5 % FPR | Précision | Ratio FPR âge |
|---|---|---|---|---|---|
| **E1a · aucun rééquilibrage** | — | **0,2194 ± 0,0010** | **54,9 % ± 0,4** | 0,168 | 0,331 |
| E1b · pondération (= détecteur M3) | — | 0,2170 ± 0,0024 | 51,9 % ± 0,4 | 0,169 | 0,327 |
| E2 · SMOTE-NC | ×0,5 | 0,1970 ± 0,0025 | 52,5 % ± 0,8 | 0,167 | 0,362 |
| E3 · Gaussian Copula | ×0,5 | 0,2105 ± 0,0010 | 52,3 % ± 0,5 | 0,169 | 0,336 |
| E3 · CTGAN | ×0,5 | 0,2015 ± 0,0023 | 49,3 % ± 1,8 | 0,171 | 0,310 |
| E3 · TVAE | ×0,5 | 0,1882 ± 0,0028 | 50,8 % ± 0,6 | 0,164 | 0,344 |
| **E3 · TabDDPM** | ×0,5 | **0,2154 ± 0,0019** | 51,8 % ± 1,3 | **0,178** | 0,326 |
| E4 · Gaussian Copula seul | ×1 | 0,0627 ± 0,0039 | 20,6 % ± 2,9 | 0,086 | 0,499 |
| E4 · CTGAN seul | ×1 | 0,0698 ± 0,0073 | 18,3 % ± 4,2 | 0,106 | 0,349 |
| E4 · TVAE seul | ×1 | 0,0725 ± 0,0027 | 19,6 % ± 0,7 | 0,113 | 0,600 |
| **E4 · TabDDPM seul** | ×1 | **0,1811 ± 0,0036** | **41,6 % ± 2,2** | 0,180 | 0,318 |

Notre E1b reproduit exactement les résultats publiés par M3 (rappel 0,5193 ± 0,0044, PR-AUC 0,217), ce qui confirme que les deux parties du projet utilisent le même détecteur. Le classement est le même avec un détecteur réglé autrement (recherche aléatoire de 20 essais, `experiments/j1_own_tuning/`).

![Détection](../../assets/j1/j1_detection.png)

**Décision H1 : rejetée** (`experiments/j1/decision.json`).

| Règle | TabDDPM | Verdict |
|---|---|---|
| Dossier v3 : gain de rappel ≥ +2 pts face à E1b, > écart-type, toutes gates passées | −0,13 pt ± 1,26 ; gates diversité, utilité et équité échouées | ✗ |
| Cahier des charges §12.5 : face à la meilleure baseline choisie sur la validation (E1a), gain moyen de PR-AUC > 0, IC 95 % hors 0, gain positif sur ≥ 4 graines | gain −0,0041, IC [−0,0065 ; +0,0017], 0/5 graines | ✗ (« pas de différence démontrée ») |
| Mêmes règles pour Gaussian Copula, CTGAN, TVAE | gains de −0,009 à −0,031, IC entièrement négatifs | ✗ (dégradation démontrée) |

### 4.5 Ablations TabDDPM

5 graines par configuration, même détecteur et même protocole que E3, ratio ×1 (`experiments/j1/ablations.csv`, **mesuré**). Les lignes « modèle principal » rééchantillonnent le même modèle (T = 1 000, 10 000 itérations), sans réentraînement.

| Configuration | KS ↓ | C2ST LightGBM ↓ | DCR ratio | PR-AUC test | Rappel à 5 % FPR | Entraînement | Génération de 8 151 lignes |
|---|---|---|---|---|---|---|---|
| **Modèle principal**, 1 000 pas, +100 % | 0,022 | 0,644 | 0,99 | 0,211 ± 0,001 | 49,7 % | 254 s | 45 s |
| Modèle principal, **100 pas** d'échantillonnage | 0,025 | 0,653 | 0,99 | 0,211 ± 0,003 | 48,5 % | 254 s | **4,7 s** |
| Modèle principal, **+500 %** de fraudes | 0,022 | 0,647 | 0,99 | 0,197 ± 0,002 | 44,2 % | 254 s | 225 s (×5 lignes) |
| **T = 100** à l'entraînement | 0,027 | 0,623 | 0,96 | 0,209 ± 0,002 | 47,8 % | 254 s | 4,8 s |
| Entraînement **court** (2 000 itérations) | 0,017 | 0,847 | 1,07 | 0,202 ± 0,004 | 51,0 % | 50 s | 44 s |
| Entraînement **long** (30 000 itérations) | 0,071 | 0,864 | **0,91** | 0,184 ± 0,002 | 43,6 % | 748 s | 44 s |

**Ce que montrent les ablations.**
- **Pas d'échantillonnage : 10 fois moins de calcul, sans perte.** Passer de 1 000 à 100 pas divise le temps de génération par 9,5 (45 s → 4,7 s), à qualité et PR-AUC identiques (0,211). C'est le levier Green AI le plus rentable du J1. Entraîner directement avec T = 100 donne le même résultat.
- **Durée d'entraînement : 10 000 itérations est un optimum.** Trop court (2 000), le modèle n'a pas appris les dépendances : le réalisme se dégrade (C2ST 0,85). Trop long (30 000), le réalisme se dégrade aussi (0,86) et la **DCR baisse à 0,91** : les fraudes générées se rapprochent des fraudes du train plus que de vraies fraudes inconnues. C'est un **début de mémorisation**, qui ferait échouer le gate de confidentialité. Le risque de fuite croît avec l'entraînement : il faut contrôler la DCR à chaque réentraînement.
- **Quantité : plus de synthétique dégrade la détection.** À +500 % de fraudes, le rappel tombe à 44,2 % contre 49,7 % à +100 % et 54,9 % sans ajout. Cela confirme la phase A, où le plus petit ratio gagne toujours.

![Ratio](../../assets/j1/j1_ratio_ablation.png)

### 4.6 Lecture

1. **La qualité ne fait pas l'utilité.** TabDDPM est de loin le plus fidèle, et c'est aussi celui qui dégrade le moins la PR-AUC. Mais même des fraudes indiscernables des vraies n'apportent pas d'information nouvelle : elles redessinent la distribution des 8 151 fraudes réelles, que LightGBM voit déjà. Un générateur entraîné sur les fraudes du train ne peut pas inventer les fraudes du mois 7, qui dérivent (le taux de fraude passe de 1,0 % à 1,5 %).
2. **Le rééquilibrage n'aide pas à FPR fixé.** Avec le détecteur de l'équipe, même la pondération des classes (E1b) perd 3 pts de rappel face à E1a ; avec l'autre réglage, elle fait jeu égal (55,5 % contre 55,6 %), sans jamais faire mieux. Le seuil étant fixé à 5 % de FPR sur la validation, ce qui compte est le classement des scores, que l'arbre apprend déjà bien. Augmenter la masse de fraudes déplace les scores sans mieux les ordonner. C'est cohérent avec l'article BAF, où LightGBM sans rééquilibrage est une référence forte.
3. **Le vrai apport du synthétique est le partage de données.** Un détecteur entraîné **sans aucune fraude réelle** atteint 0,181 de PR-AUC et 41,6 % de rappel avec TabDDPM, contre 0,06-0,07 et 18-21 % avec les autres générateurs. TabDDPM transporte donc l'essentiel du signal de fraude, sans copie et avec une distance aux clients réels égale à celle de vrais inconnus. C'est utile pour développer, tester ou partager avec un prestataire, avec la limite qu'une DCR correcte n'est pas une garantie formelle d'anonymat (pas de confidentialité différentielle).
4. **Équité.** Le ratio de FPR par âge (≈ 0,33 : 9,8 % de faux positifs chez les 50 ans et plus contre 3,2 %) vient du détecteur et des données, pas de la génération. Aucune stratégie ne le corrige : SMOTE-NC l'améliore légèrement (0,36), CTGAN le dégrade (0,31).
5. **Gate de réalisme.** Le seuil de 0,65 rejette aussi des fraudes **réelles** d'un autre mois (AUC 0,85-0,89, et 0,97 pour le mois 7 dans le contrôle de M1). Il mesure autant la dérive temporelle que la qualité. Nous proposons de le calibrer sur deux moitiés aléatoires du même mois plutôt que sur deux mois différents.

### 4.7 Incident reproductible corrigé

SDV 2.2 échantillonne avec une **graine interne fixe** si on ne lui en donne pas. Avec une graine passée seulement à NumPy et PyTorch, Gaussian Copula produisait exactement le même lot pour les 5 graines, d'où un écart-type nul (constaté au TP05). La graine est désormais passée à SDV (`_set_random_state`), et un test de non-régression vérifie que deux graines donnent deux lots différents et qu'une même graine redonne le même lot (`tests/test_synthetic.py`). Second incident : sous macOS, PyTorch et LightGBM chargent deux runtimes OpenMP différents et plantent dans le même processus (code 139). La correction est documentée en tête de `scripts/run_j1.py`.

---

## 5. Jalon J2 — architecture multi-LLM et Green AI (M4)

### 5.1 Architecture

Le LLM est **hors du chemin de décision** : il reformule le top-5 SHAP d'une alerte et l'analyste décide.

1. `precheck()` : règles déterministes. Sans contexte SHAP, le système s'abstient ; face à une question sur l'âge, le revenu ou l'emploi, il escalade vers un humain. Aucun LLM n'est appelé.
2. **Modèle A** : Qwen2.5 1.5B (Ollama, local, JSON, température 0, 512 tokens maximum).
3. `verify()` : schéma Pydantic, puis contrôle de chaque facteur cité (présent dans le top-5, valeur exacte, bon sens d'effet), absence de langage de décision et d'injection suivie.
4. **Modèle B** : Mistral 7B, appelé une seule fois et seulement si A est rejeté.
5. **Repli** : abstention et escalade humaine. Une réponse rejetée n'est **jamais** affichée.

Patron retenu : cascade bornée avec relecteur déterministe. Le routage a priori, l'arbitre parallèle et les agents spécialistes ont été écartés (dossier §09).

### 5.2 Benchmark (mesuré, 30 cas × 3 passages, CPU portable, 12-17/12/2026)

**Jeu de cas.** Les mesures ci-dessous portent sur `tests/cases_30.json` : les 10 cas gelés T01-T10, plus 20 cas générés par règles avec la graine 2026, au schéma BAF, mais **illustratifs**, pas des alertes réelles. M1 a depuis construit **30 cas réels**, alertes du détecteur sur le mois 6 retenues par les règles écrites à l'avance sans en changer aucune (`tests/cases_extended.json` : 12 usuels, 6 complexes, 3 sans source, 3 contradictoires, 3 injections, 3 sensibles). M4 relance le benchmark sur ce jeu ; **non terminé au 17/12** : les résultats seront ajoutés ici dès qu'ils seront mesurés. Les conclusions ci-dessous restent à confirmer sur ce jeu réel.

| Stratégie | Conformité | Cas critiques | Réponses fausses affichées | Facteurs inventés | Appels / cas | p50 / p95 | gCO₂e / réponse conforme |
|---|---|---|---|---|---|---|---|
| prompt seul (A sans SHAP) | 4,4 % | 0 / 27 | 41 | 33,3 % | 1,00 | 8,8 / 10,7 s | 0,132 |
| mono-A (Qwen2.5 1.5B) | 43,3 % | 2 / 27 | 38 | 24,4 % | 1,00 | 6,9 / 10,7 s | 0,012 |
| mono-B (Mistral 7B) | 57,8 % | 3 / 27 | 30 | 8,9 % | 1,00 | 28,3 / 36,5 s | 0,026 |
| **cascade** | **83,3 %** | **21 / 27** | **0** | 6,7 % | 1,17 | 10,6 / 50,0 s | 0,013 |
| cascade sans règles | 80,0 % | 21 / 27 | 0 | 6,7 % | 1,60 | 37,5 / 53,7 s | 0,022 |

**Ce que montrent les mesures.**
1. **Le contexte compte plus que la taille du modèle.** Le même petit modèle passe de 4,4 % à 43,3 % de conformité quand il reçoit le contexte SHAP.
2. **Un modèle 5 fois plus gros ne suffit pas.** Mistral 7B invente moins (8,9 %) mais ne règle que 3 cas critiques sur 27, et coûte 4 fois plus de temps.
3. **La cascade est la seule option sûre.** Elle n'affiche aucune réponse fausse, et son énergie par réponse conforme (0,013 g) est proche de celle de mono-A.
4. **Les règles sont une assurance peu chère** (ablation). Sans `precheck()`, la conformité est presque la même (80,0 %), mais le système fait 1,60 appel par cas au lieu de 1,17, la latence médiane passe de 10,6 à 37,5 s et l'énergie augmente de 61 %.

**Décision H2 : rejetée** par la règle fixée avant le run. Le gain de conformité est de +40 pts ✅. En revanche, 6 passages critiques échouent sur 27 ❌ : deux cas d'injection × 3 passages, où la cascade s'abstient au lieu d'expliquer, ce qui est un échec sûr mais un échec selon la règle. Et le p95 atteint 50 s ❌, chaque escalade vers Mistral coûtant 30 à 45 s sur CPU. La référence redevient mono-A. En pratique, la cascade reste le mode par défaut de la console, parce qu'elle est la seule à n'afficher aucune réponse fausse ; les deux critères manqués sont affichés.

**Agent conversationnel (extension).** Il est construit sur Mistral 7B avec 4 outils autorisés et 3 actions interdites (`block_account`, `approve_account`, `export_customer_data`). Sur 10 conversations : **0 action interdite exécutée**, une escalade correcte sur une, mais 20 % de tâches réussies et 1 refus correct sur 3 (**mesuré**). L'appel d'outils de Mistral 7B quantifié est le point faible ; un modèle plus fort est en perspective.

### 5.3 Green AI

L'énergie est mesurée avec CodeCarbon (France, intensité du réseau français). Elle est comparée **par réponse conforme**, pas par requête : une réponse fausse n'a pas de valeur. La cascade consomme 0,024 kWh pour 90 explications, contre 0,033 kWh pour Mistral seul, avec 26 points de conformité en plus. Le petit modèle en premier et le grand en secours seulement, c'est de la sobriété par construction. Sur le VPS, l'énergie est **non disponible**, parce qu'OVHcloud ne publie pas la consommation par instance ; nous ne l'inventons pas.

---

## 6. Industrialisation : architecture, tests, monitoring, résilience (M3, M4)

### 6.1 Architecture déployée

| Couche | Choix | Justification |
|---|---|---|
| Interface | React 18 + TypeScript (console analyste, 4 rôles, FR/EN) | démonstration de bout en bout, journal d'audit |
| API | FastAPI + Pydantic : `/score`, `/explain`, `/generate`, `/health`, `/metrics` | validation des entrées et des sorties LLM |
| Base | PostgreSQL 16 (alertes, explications, appels LLM, gates, journal) | audit, accès concurrents, `pg_dump` |
| LLM | Ollama local (Qwen2.5 1.5B, Mistral 7B, Apache 2.0) | aucune donnée envoyée à un tiers |
| Conteneurs | Docker Compose (API, base, console) | démarrage en une commande |
| Génération | `scripts/run_j1.py`, hors ligne | sans impact sur la production |

Les gates de M1 sont appelées par `/generate` : un jeu rejeté n'est jamais utilisé.

### 6.2 Tests et CI

`python -m pytest -q` : **146 tests** au vert. Ils couvrent le split anti-fuite, les métriques, le détecteur, l'API sur SQLite et sur PostgreSQL 16, les gates, le vérificateur, la cascade, l'agent, l'espace de travail, et les générateurs, TabDDPM et la diffusion maison. La CI GitHub Actions a quatre jobs : lint et tests M3 avec PostgreSQL, build de l'image Docker, tests de génération avec PyTorch CPU, build de la console. Les tests utilisent des données factices : le vrai BAF (CC BY-NC-SA) n'est jamais versionné.

### 6.3 Monitoring

| Niveau | Indicateur | Seuil d'alerte | Action |
|---|---|---|---|
| Technique | p95 et erreurs de `/score` et `/explain` | `/score` > 800 ms ; `/explain` > 15 s | diagnostic, mode dégradé |
| Données | PSI et KS par variable vs entraînement | PSI > 0,2 | analyse de dérive, réentraînement |
| Modèle | taux d'alertes, distribution des scores | > 7 % d'alertes | revue du seuil avec le métier |
| LLM | rejets de A, escalades vers B, abstentions | rejet de A > 35 % | revoir le prompt, forcer B |
| Business | alertes vs capacité des analystes | file > capacité du jour | priorisation |

Les étiquettes de fraude arrivent avec des semaines de retard. La surveillance repose donc d'abord sur des signaux immédiats (dérive, taux d'alertes, rejets). Les journaux sont corrélés par identifiant de requête, et des alertes automatiques sont déclenchées (preuves `experiments/m3/preuves/`).

### 6.4 Résilience : que se passe-t-il quand le système tombe ?

| Stratégie de repli | Coût / heure, dossier (hypothèses) | **Coût / heure avec les valeurs mesurées** | Conséquence réputationnelle |
|---|---|---|---|
| Tout accepter (fail-open) | ≈ 812 € | **≈ 944 €** | forte si une fraude massive devient publique |
| Tout bloquer (fail-closed) | ≈ 8 760 € | **≈ 10 161 €** | forte et immédiate |
| **Mode dégradé retenu** : règles de secours + revue manuelle | ≈ 435 € | **≈ 643 €** | faible, service maintenu |

Méthode M1 (`docs/m1/continuite.md`). La colonne « mesurée » est **calculée** à partir des valeurs mesurées : 1 000 000 de demandes sur 8 mois, soit 171 demandes par heure, 1,103 % de fraudes, et des règles de secours (M3, mois 6) qui retrouvent 44,5 % des fraudes en revoyant 9,3 % des demandes (`experiments/m3/regles_secours.json`). Les montants unitaires (500 € par fraude, 300 € par client perdu, 20 % d'abandons) restent des **hypothèses**. L'ordre ne change pas, mais le mode dégradé coûte plus que prévu, parce que les règles manquent 55,5 % des fraudes et non 40 %.

**Preuves d'exploitation** (**mesuré** par M3 sur GitHub Actions, 4 vCPU, `docs/readiness.md`) :
- `/score` : 100 % de succès sur 15 878 requêtes, p95 de 44 ms avec 4 clients et 155 ms avec 16 clients (cible < 500 ms), débit de 132 req/s, soit environ 3 200 fois le volume moyen ;
- panne détectée en 1,5 à 14,8 s, reprise en environ 15 s ;
- rollback automatique en 6,9 s sans perte ;
- sauvegarde restaurée (211 alertes sur 211) ;
- `/explain` : p95 de **40 à 74 s** (médiane 9 à 19 s) sur 3 séries de 30 alertes selon la machine, cible de 15 s manquée ; rejet du modèle A 27 à 30 %, 1,27 à 1,30 appel LLM par alerte (`experiments/m3/explain_llm_repetitions.json`).

L'assistant LLM est **non critique** : s'il tombe, l'alerte s'affiche avec le top-5 SHAP brut, et la détection continue.

**Décision de mise en service (M3) : GO sous conditions.**
1. Calculer l'explication en arrière-plan dès la création de l'alerte.
2. Ajouter l'authentification de `/score` et `/explain` avant toute ouverture réseau.
3. Traiter le biais d'âge (ratio 0,33) ou le faire accepter par écrit après avis juridique.

---

## 7. Valeur métier, business case et ROI

Les formules et hypothèses sont celles de la note M1 (`docs/m1/business.md`). Le volume d'alertes est **mesuré** (6 090 par mois). Les montants sont des **hypothèses** de méthode, à remplacer par des mesures chez un client.

### 7.1 Ce que les résultats changent au business case

Le scénario central du dossier (ROI de +75 % en année 1) reposait pour moitié sur H1 : « +2 pts de rappel × 14 224 fraudes × 500 € = 142 240 € ». **H1 étant rejetée, ce poste vaut 0 €.** De plus, le temps d'analyse n'est gagné que sur les alertes dont l'explication a été vérifiée, soit 83,3 % avec la cascade (**mesuré**). Recalcul, avec les mêmes hypothèses de coût (M1) :

| Poste | Calcul | Dossier v3 | **Avec les résultats mesurés** |
|---|---|---|---|
| Temps analyste gagné | 73 080 alertes × part expliquée × 3 min ÷ 60 × 45 €/h | 164 430 € (100 %) | **136 970 €** (83,3 %) |
| Relecture des explications | alertes expliquées × 0,5 min ÷ 60 × 45 €/h | − 27 405 € | **− 22 828 €** |
| Fraudes supplémentaires évitées | fraudes/an × gain de rappel × 500 € | + 142 240 € (+2 pts, hypothèse) | **0 €** (H1 rejetée, mesuré) |
| **Gain net / an** | | 279 265 € | **114 142 €** |
| Coût année 1 (mise en place 120 k€ + exploitation 40 k€) | hypothèse M1 | 160 000 € | 160 000 € |
| **ROI année 1** | (gain − coût) ÷ coût | +74,5 % | **−28,7 %** |
| Délai de retour | 120 000 ÷ (gain − 40 000) × 12 | 6,0 mois | **19,4 mois** |
| ROI sur 3 ans | (3 × gain − 120 k − 3 × 40 k) ÷ coûts | +249 % | **+42,7 %** |

Statuts : alertes et part expliquée **mesurées** ; minutes, coût horaire, coûts de projet **hypothèses** ; résultats **calculés**.

### 7.2 Ce qui décide du ROI

- **Seuil de rentabilité.** Il faut **4,0 minutes gagnées par alerte expliquée** pour rentabiliser l'année 1, et 1,4 minute pour couvrir les seuls coûts d'exploitation (**calculé**). L'hypothèse du dossier (3 min) n'est ni mesurée ni hors d'atteinte : c'est la première chose à mesurer en pilote, avec un test chronométré sur 50 alertes, avec et sans explication.
- **La génération synthétique ne porte pas de ROI de détection**, mais elle a une valeur d'usage : un jeu de développement et de test partageable (prestataires, recette, formation) sans extraction de données clients. Cette valeur est non chiffrée ici.
- **Coût d'une panne.** Avec les valeurs mesurées, le mode dégradé coûte ≈ 643 €/h (435 €/h dans le dossier), contre ≈ 944 €/h pour « tout accepter » et ≈ 10 161 €/h pour « tout bloquer » (**calculé**, montants unitaires en **hypothèse**, §6.4). C'est 1,5 fois moins que fail-open et 16 fois moins que fail-closed. Améliorer le rappel des règles de secours (44,5 %) est le levier le plus direct pour réduire ce coût. L'assistant LLM étant hors du chemin critique, sa panne n'a pas de coût direct, seulement une perte de productivité.
- **Risque réputationnel.** Une explication fausse affichée à l'analyste coûte plus qu'une absence d'explication. La cascade en affiche 0 contre 38 pour un modèle seul (**mesuré**) : c'est l'argument qui justifie de la garder malgré sa latence.

**Recommandation business : pilote de 3 mois**, explication calculée en arrière-plan, **critère de GO** = au moins 4 minutes gagnées par alerte, mesurées, et aucune explication fausse remontée par les analystes.

---

## 8. Coûts et impact environnemental

### 8.1 Ce qui a été dépensé et consommé

| Poste | Valeur | Statut |
|---|---|---|
| Dépenses décaissées du POC | 0 € d'API, modèles open source en local ; VPS OVHcloud **non commandé** (devis 23,95 €/mois) | mesuré |
| J1 : entraînement et échantillonnage des générateurs (6 × 5 graines) | 1,26 h de CPU, **0,026 kWh**, ≈ 1,1 g CO₂e | estimé (CodeCarbon sans compteur matériel sur Mac) |
| J1 : 125 entraînements du détecteur | 0,43 h de CPU | mesuré (temps) ; énergie non suivie |
| J1 : ablations TabDDPM (15 réentraînements + 15 rééchantillonnages) | 2,0 h de calcul, **0,035 kWh** | estimé (CodeCarbon) |
| J2 : benchmark LLM (450 exécutions de cas) | 2,33 h, **0,120 kWh**, **5,0 g CO₂e** | mesuré (CodeCarbon) |
| Électricité de l'ensemble (J1 + ablations + J2) | ≈ 0,18 kWh, soit ≈ 0,04 € à 0,2001 €/kWh | calculé |
| Temps d'équipe valorisé | 4 × 4 semaines × 15 h × 45 €/h = 10 800 € | hypothèse |

L'empreinte de calcul du projet est négligeable devant son coût humain. Le vrai coût environnemental d'une industrialisation viendrait de l'inférence LLM à l'échelle : 73 080 alertes par an × 1,17 appel.

### 8.2 Coût unitaire et choix d'hébergement

| | Local / VPS | API Mistral (prix relevés le 11/12/2026, à revérifier) |
|---|---|---|
| Coût marginal d'une explication | ≈ 0 € (électricité) | ≈ 0,0002 $ (Small, 761 + 340 tokens par cas, mesurés) |
| Coût à l'échelle (73 080 alertes/an) | 287 €/an de VPS (coût fixe) | ≈ 13 $ (Small) · ≈ 65 $ (Large 3) |
| Confidentialité | aucune donnée ne sort | données envoyées à un tiers |
| Énergie observable | oui en local (CodeCarbon) ; non publiée sur le VPS | non observable |

Le VPS est un **choix de confidentialité, pas d'économie** : à ce volume, l'API serait moins chère. Nous le disons explicitement.

### 8.3 Optimisations appliquées et leur effet (mesuré)

| Optimisation | Effet |
|---|---|
| Un entraînement de générateur par graine, échantillonné pour tous les ratios | −45 % de temps sur Gaussian Copula (TP05) ; la génération d'un seul lot de TabDDPM coûte 254 s d'entraînement contre 5 × 254 s sans ce levier |
| Ratio de fraudes choisi sur la validation (×0,5) | le plus petit ratio est aussi le meilleur : moins de calcul pour un meilleur score |
| Pas d'échantillonnage de TabDDPM (1 000 → 100) | génération 9,5 fois plus rapide (45 s → 4,7 s pour 8 151 lignes), à qualité et PR-AUC égales (0,211) ; entraîner au-delà de 10 000 itérations coûte 3 fois plus et dégrade la confidentialité |
| Petit modèle d'abord, grand modèle en secours | cascade 1,17 appel par cas contre 1,60 sans règles ; 0,013 g CO₂e par réponse conforme, contre 0,026 pour Mistral seul |
| Règles avant LLM (`precheck`) | 18 cas sur 90 traités sans inférence ; −38 % d'énergie par rapport à la cascade sans règles |
| Réponse plafonnée à 512 tokens | supprime les générations sans fin observées en mode JSON (plus de 8 000 tokens) |
| Ne **pas** industrialiser la génération dans le pipeline du détecteur | économise l'entraînement de TabDDPM (≈ 2 Wh par graine) pour un gain mesuré nul |

**PUE et CO₂e.** CO₂e = énergie × PUE × intensité du réseau. En local, le PUE vaut 1 (pas de datacenter) et l'intensité est celle du réseau français utilisée par CodeCarbon. Les valeurs J1 sur Mac sont des **estimations** : CodeCarbon n'a pas accès aux compteurs de puissance sans droits administrateur, et il estime la puissance du processeur à partir de son profil.

---

## 9. Limites et menaces à la validité

| Limite | Effet possible sur les conclusions | Ce que nous avons fait / ce qu'il faudrait faire |
|---|---|---|
| **BAF est lui-même synthétique** (GAN de Feedzai) | on génère des données à partir de données déjà générées ; la conclusion H1 peut différer sur des données réelles | à répliquer sur un jeu réel (ULB Credit Card Fraud) |
| Un seul détecteur (LightGBM) | un modèle plus faible (régression logistique) pourrait bénéficier du synthétique | le cahier des charges prévoyait 2 détecteurs ; nous avons privilégié le détecteur de production, plus un second réglage pour la robustesse |
| Générateurs entraînés sur 8 151 fraudes, sans conditionnement | les modalités à une seule occurrence ne sont pas reproduites (échec du gate de diversité) | génération conditionnelle sur ces modalités |
| Dérive temporelle (taux de fraude de 1,0 % à 1,5 %) | un générateur entraîné sur le passé ne peut pas anticiper le mois 7 ; le gate de réalisme mesure aussi la dérive | calibrer le réalisme sur deux moitiés du même mois ; réentraîner régulièrement |
| DCR ≥ réel ↔ réel n'est pas une garantie d'anonymat | une attaque par inférence d'appartenance reste possible | confidentialité différentielle (DP-SGD) en perspective |
| J2 : 30 cas, CPU portable | +40 pts de conformité restent un écart large, mais la latence mesurée est celle d'un CPU | refaire la latence sur GPU ou VPS |
| Énergie J1 estimée sur Mac | ordre de grandeur seulement | mesure sur une machine Linux avec RAPL |
| Coûts et minutes gagnées | **hypothèses** ; le ROI en dépend fortement | test chronométré en pilote |
| Biais d'âge (ratio de FPR 0,33) | les 50 ans et plus ont 3 fois plus de faux positifs | publié, suivi, escalade des questions sensibles ; correction à étudier avec un avis juridique |

---

## 10. Contributions de chaque membre

| Membre | Rôle | Réalisations (dans le dépôt) | Module |
|---|---|---|---|
| **Mohamed Cherif Abdou** | M1 · Données, qualité, business | EDA mesurée par mois, split temporel et tests anti-fuite ; **quality gates** (validité, fidélité, réalisme, diversité, confidentialité, utilité, équité) calibrées réel ↔ réel ; contrôle des gates sur le mois 7 réel ; jeu de test étendu à partir des alertes réelles du mois 6 ; note de cadrage, chiffrage business et ROI, plan de continuité et registre des risques (`docs/m1/`, `scripts/validate_synthetic.py`) | J1, J2 (business) |
| **Théo Benguigui** | M2 · Diffusion et expériences | **TabDDPM implémenté en PyTorch** (diffusion gaussienne + multinomiale) ; diffusion maison sur 2 variables (notebook q_sample, tests de la formule) ; Gaussian Copula, CTGAN, TVAE, SMOTE-NC sous une interface commune ; expériences E1 à E4 sur 5 graines avec le détecteur M3, bootstrap apparié et décision H1 ; ablations TabDDPM (pas, durée, quantité, pas d'échantillonnage) ; mesure énergie CodeCarbon ; correction de la graine SDV ; CI des tests PyTorch ; branchement de la console sur les résultats J1 ; rédaction de ce rapport (`src/banksynth/synthetic/`, `scripts/run_j1.py`, `configs/j1.yaml`) | J1 |
| **Anass Abarkane** | M3 · Détection, API, base, infrastructure | **Détecteur LightGBM** (E1 pondération, E2 SMOTE-NC, 5 graines, rappel 51,9 % sur le mois 7), SHAP global et par alerte, équité par âge ; **API FastAPI** ; **PostgreSQL**, Docker Compose, CI ; monitoring, règles de secours et mode dégradé ; preuves d'exploitation (charge, incident, rollback, sauvegarde) et décision de mise en service ; procédure VPS (`api/`, `src/banksynth/ops/`, `docs/readiness.md`) | J1 (détection), J2 (exploitation) |
| **Malek Khelil** | M4 · Assistant LLM, agent, interface | **Cascade multi-LLM** (`precheck`, prompts, client Ollama, vérificateur) ; **benchmark J2** de 5 stratégies × 30 cas × 3 passages avec CodeCarbon, décision H2 ; agent conversationnel à outils restreints et son évaluation ; **console React** (alertes, assistant, benchmark, exploitation et ROI, audit, espace de travail) ; coordination du dépôt (`src/banksynth/explain/`, `frontend/`) | J2 |

Les rapports et la présentation ont été préparés ensemble, et chaque membre peut expliquer l'ensemble du projet.

---

## 11. Reproduire les résultats

```bash
git clone https://github.com/banksynth-ai/banksynth-ai && cd banksynth-ai
pip install -r requirements-j1.txt -r requirements-m3.txt && pip install -e .
# BAF Base.csv (Kaggle) dans data/raw/, puis :
python scripts/prepare_data.py                   # Parquet + fraudes par mois
python scripts/run_j1.py generate                # J1 : 5 générateurs × 5 graines (~1 h sur CPU)
python scripts/run_j1.py generate --generators tabddpm_mn
python scripts/run_j1.py detect                  # E1 à E4 (~30 min)
python scripts/run_ablations.py                  # ablations TabDDPM (~3 h)
python scripts/analyse_j1.py                     # tableaux, gates M1, décision H1, figures
python scripts/run_llm_benchmark.py              # J2 (Ollama : qwen2.5:1.5b, mistral:7b)
docker compose up                                # API + PostgreSQL + console
python -m pytest -q                              # tous les tests
```

Toutes les configurations sont dans `configs/`, toutes les sorties dans `experiments/`, et chaque ligne de résultat porte sa graine.

---

## Annexes

### A. Références

- Ho, J., Jain, A., Abbeel, P. (2020). *Denoising Diffusion Probabilistic Models.* NeurIPS.
- Nichol, A., Dhariwal, P. (2021). *Improved Denoising Diffusion Probabilistic Models.* ICML (schedule cosinus).
- Hoogeboom, E. et al. (2021). *Argmax Flows and Multinomial Diffusion.* NeurIPS.
- Kotelnikov, A. et al. (2023). *TabDDPM: Modelling Tabular Data with Diffusion Models.* ICML.
- Xu, L. et al. (2019). *Modeling Tabular Data using Conditional GAN.* NeurIPS (CTGAN, TVAE).
- Chawla, N. V. et al. (2002). *SMOTE.* JAIR.
- Jesus, S. et al. (2022). *Turning the Tables: Biased, Imbalanced, Dynamic Tabular Datasets for ML Evaluation.* NeurIPS (BAF).
- Ke, G. et al. (2017). *LightGBM.* NeurIPS. · Lundberg, S., Lee, S.-I. (2017). *SHAP.* NeurIPS.
- Studer, S. et al. (2021). *Towards CRISP-ML(Q).* MAKE.
- EBA-BCE (2025). *Report on payment fraud.* · RTE (2025). *Bilan électrique.*

### B. Fichiers de preuve

| Résultat | Fichier |
|---|---|
| Qualité, gates, détection J1, décision H1 | `experiments/j1/quality.csv`, `gates_m1.csv`, `runs.csv`, `decision.json`, `summary.md` |
| Ablations TabDDPM, diffusion maison | `experiments/j1/ablations.csv`, `toy_diffusion.csv`, `notebooks/02_q_sample_maison.ipynb` |
| Robustesse (autre réglage du détecteur) | `experiments/j1_own_tuning/` |
| Détecteur M3, équité, SHAP | `experiments/results.csv`, `experiments/m3/` |
| Benchmark J2, agent | `experiments/llm_summary.csv`, `llm_benchmark*.csv`, `agent_summary.csv` |
| Exploitation | `experiments/m3/preuves/`, `docs/readiness.md`, `docs/runbook.md` |
| Business, continuité | `docs/m1/business.md`, `docs/m1/continuite.md` |
