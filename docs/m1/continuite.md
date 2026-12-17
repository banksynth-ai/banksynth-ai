# Continuité, exploitation et registre des risques — BankSynth AI (M1)

Source : dossier BSA-DP-003 v3.0, sections 14 et 15. Le repli est **testé en démonstration** (dossier, livrable M1 tâche 6), pas seulement décrit.

## 1. Plan de continuité

| Composant | Criticité | Repli | Objectif |
|---|---|---|---|
| Détecteur `/score` | Critique | Règles de secours automatiques (contrôle de santé, disjoncteur) | Bascule < 1 min ; reprise < 4 h |
| VPS LLM (A et B) | Non critique | Point de panne unique : l'alerte s'affiche avec le top-5 SHAP brut ; repli possible sur le portable (Ollama) | < 1 jour ouvré |
| Générateurs | Hors ligne | Aucun impact sur la production | — |
| PostgreSQL | Importante (audit) | `pg_dump` quotidien, volume persistant | Perte max. 24 h |

**Coût d'une heure d'indisponibilité** (hypothèses, section 12 du dossier) :

| Stratégie | Coût estimé / heure | Conséquence |
|---|---|---|
| Tout accepter (fail-open) | ≈ 812 € | Forte si une fraude massive devient publique |
| Tout bloquer (fail-closed) | ≈ 8 760 € | 20 % des clients légitimes abandonnent × 300 € |
| Mode dégradé (règles + revue manuelle de 10 % des demandes) — **retenu** | ≈ 435 € | Faible : service maintenu |

Calcul « tout accepter » : ≈ 148 demandes / h × 1,1 % × 500 € ≈ 812 € / h (**hypothèse**). Calcul « tout bloquer » : 147,6 demandes / h × 98,9 % de clients légitimes × 20 % × 300 € ≈ **8 760 €** (le dossier est juste : seuls les clients légitimes comptent). Calcul « mode dégradé » : 40 % des fraudes manquées (325 €) + 10 % des demandes revues en 10 min à 45 €/h (111 €) ≈ 435 €.

**Avec les valeurs mesurées** (calculé ; 1 000 000 de demandes sur 8 mois, soit 171 / h, 1,103 % de fraudes ; règles de secours de M3 : 44,5 % des fraudes retrouvées, 9,3 % des demandes revues) : tout accepter ≈ 944 €/h, tout bloquer ≈ 10 161 €/h, mode dégradé ≈ 643 €/h. L'ordre ne change pas, mais le mode dégradé coûte plus cher que prévu, car les règles manquent 55,5 % des fraudes et non 40 %. Les 500 €, 300 € et 20 % restent des **hypothèses**.

## 2. Surveillance (monitoring)

| Niveau | Indicateurs | Seuil d'alerte | Action |
|---|---|---|---|
| Technique | Disponibilité, p95, erreurs de `/score` et `/explain` | p95 `/score` > 800 ms ; `/explain` > 15 s | Diagnostic ; mode dégradé |
| Données | PSI et KS par variable, par rapport à l'entraînement | PSI > 0,2 | Analyse de dérive ; réentraînement |
| Modèle | Taux d'alertes, scores, rappel sur fraudes confirmées | Taux d'alertes > 7 % | Revue du seuil avec le métier |
| LLM | Rejet de A, escalades vers B, abstentions, motifs | Rejet de A > 35 % | Revoir le prompt ; forcer B |
| Business | Alertes vs capacité des analystes | File > capacité du jour | Priorisation |

Les étiquettes de fraude arrivent avec des semaines de retard : la surveillance repose d'abord sur des signaux immédiats (dérive, taux d'alertes, rejets), puis sur la performance réelle.

## 3. Registre des risques

Probabilité × impact selon le dossier (section 15). Propriétaire indiqué quand il relève de M1.

| Code | Risque | Mitigation | Propriétaire |
|---|---|---|---|
| R1 | TabDDPM n'améliore pas la détection | Quatre baselines ; résultat négatif documenté | M2 (mesure) ; M1 (quality gates) |
| R2 | Mémorisation de lignes réelles | DCR, zéro copie exacte (gate « confidentialité ») | M1 |
| R3 | Explication inexacte du LLM | `verify()`, cascade, abstention | M4 |
| R4 | Retard d'intégration | Formats fixes, données factices | Tous |
| R5 | Calcul trop lent | Un entraînement par graine ; GPU Kaggle | M2 |
| R6 | VPS unique (A et B) | Repli SHAP brut, portable, sauvegarde | M3 / M4 |
| R7 | Biais d'âge du détecteur (ratio FPR 0,33) | Escalade des questions sensibles ; suivi du ratio (seuil usuel 0,8) | M3 ; M1 pour le suivi des données |
| R8 | Accès réseau aux modèles bloqué | Mode live sur portable avec Ollama | M4 |
| R9 | Qwen 1,5B trop faible | Mistral 7B en secours ; mono-B mesuré | M4 |

## 4. Données et conformité (volet M1)

- **RGPD** : aucune donnée personnelle réelle dans le POC. Les données synthétiques ne sont **pas** présentées comme anonymes sans test de proximité (gate DCR).
- **Données BAF** : licence CC BY-NC-SA 4.0 (usage non commercial). Données brutes et générées **hors Git** (`data/raw/`, `data/synthetic/`).
- **Biais** : le biais d'âge vient du détecteur et des données, pas de l'assistant. Le ratio FPR est publié et suivi.
- **Fuite temporelle** : mois 0-5 pour l'entraînement, 6 pour la validation, 7 pour le test (une seule utilisation). Un test automatique de non-fuite doit échouer en cas de chevauchement.
- **DORA** : incidents informatiques majeurs à déclarer ; suivi du prestataire d'hébergement (OVHcloud).
- **Règlement IA** : la notation de crédit est classée à haut risque, la fraude financière est exclue (annexe III). Qualification à confirmer par un juriste.

## 5. Conditions de reprise après incident sur les données

1. Restaurer la dernière sauvegarde PostgreSQL (perte max. 24 h).
2. Rejouer les alertes manquantes depuis `data/processed/` (JSONL) avec `scripts/m3_rejouer_flux.py`.
3. Vérifier le rapport de gates du jeu synthétique utilisé (`gate_report` en base).
4. Consigner l'incident dans le registre (date, durée, impact, action).
