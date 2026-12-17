# BankSynth AI · Partie M3 : détection, API, base et infrastructure

Ce dossier contient le détecteur LightGBM, l'API FastAPI, la base PostgreSQL, le monitoring et le mode
dégradé. Il s'ajoute au dépôt existant sans modifier le code de M1, M2 et M4.

Pour l'oral : [docs/M3_explication.md](docs/M3_explication.md). Pour le serveur :
[docs/deploiement_vps.md](docs/deploiement_vps.md).

## 1. Copier l'archive dans le dépôt

Décompresse à la racine du dépôt, sur une branche. Deux fichiers communs sont remplacés, avec des
changements limités :

| Fichier | Changement |
|---|---|
| `.gitignore` | autorise les deux documents M3 dans `docs/` ; ignore sauvegardes, base locale, essais factices |
| `pyproject.toml` | `pythonpath` contient aussi la racine, pour que les tests trouvent `api/` |

Le `README.md` de l'équipe n'est pas touché.

## 2. Démarrer en une commande

```powershell
docker compose up --build
```

L'API répond sur http://localhost:8000/docs (documentation interactive). Le modèle entraîné est fourni
dans `artifacts/detecteur/`. Sans Ollama, l'API démarre quand même : `/health` signale le mode dégradé
et `/explain` renvoie le top-5 SHAP brut. Pour une démo sans LLM, mets `BANKSYNTH_CASCADE=stub` dans
`.env` : les réponses sont alors factices et marquées `simule: true`.

## 3. Développer et tester

```powershell
py -3.12 -m venv .venv
```

```powershell
.venv\Scripts\python -m pip install -r requirements-m3.txt
```

```powershell
.venv\Scripts\python -m pytest -q
```

API sans Docker (SQLite dans `banksynth.db`) :

```powershell
.venv\Scripts\python -m uvicorn api.main:app --app-dir . --port 8000
```

Le premier lancement est lent sous Windows (analyse antivirus des paquets) : compte 1 à 2 minutes.

## 4. Refaire les mesures

Place `Base.csv` dans `data/raw/` ou ajoute `--donnees chemin\Base.csv`. Ajoute `--factice` pour essayer
le code sans les données.

| Commande (`.venv\Scripts\python scripts\...`) | Effet | Mois lu |
|---|---|---|
| `m3_entrainer.py regles` | mesure les règles de secours, conseille un seuil | 6 |
| `m3_entrainer.py recherche` | compare les hyperparamètres | 6 |
| `m3_entrainer.py validation` | E1 et E2, 5 graines | 6 |
| `m3_entrainer.py artefact` | modèle de l'API, SHAP global, top-5 par alerte, équité | 6 |
| `m3_entrainer.py test` | E1 et E2, évaluation finale, **une seule fois** | 7 |
| `m3_charger_experiences.py` | copie `results.csv` dans la table `experiments` | |
| `m3_rejouer_flux.py --mois 6 --n 1000` | rejoue des demandes contre l'API, mesure la latence | 6 |
| `m3_tester_vps.py --api http://localhost:8000` | test final avec de vrais modèles | |
| `m3_mesurer_explain.py --n 30` | latence de `/explain`, puis de Mistral et Qwen 7B seuls | |
| `m3_smoke.py` | contrôle rapide après un déploiement | |
| `m3_deployer.py VERSION` | met à jour l'API, revient en arrière si le contrôle échoue | |
| `m3_charge.py --paliers 4 16` | test de charge, adresse locale seulement | |
| `m3_incident.py --ollama NOM` | arrête de vrais services et vérifie les replis | |

**Pas assez de mémoire pour Ollama ?** Dans l'onglet Actions de GitHub, lance « Mesure LLM » ou « Preuves
d'exploitation » : tout tourne sur une machine GitHub.

Le verrou `experiments/m3/test_mois7.json` bloque une seconde évaluation du mois 7. Ne l'efface pas :
changer le modèle après avoir vu le test fausserait le résultat. Le mois 7 a aussi servi, après coup et sans
les étiquettes de fraude, à mesurer la dérive et la latence (`flux_mois7.json`).

## 5. Résultats mesurés

Vrai `Base.csv` (1 000 000 lignes), 5 graines, seuil fixé sur le mois 6 à 5 % de faux positifs.

| Expérience | Mois | Rappel (seuil du mois 6) | FPR observé | PR-AUC | Rappel à 5 % FPR exact | Ratio FPR âge |
|---|---|---|---|---|---|---|
| E1 pondération | 6 | 52,9 % ± 0,2 | 5,0 % | 0,180 ± 0,001 | 52,9 % ± 0,2 | 0,33 |
| E2 SMOTE-NC | 6 | 51,4 % ± 0,4 | 5,0 % | 0,167 ± 0,001 | 51,4 % ± 0,4 | 0,33 |
| E1 pondération | **7 (test)** | 51,9 % ± 0,4 | 3,8 % | 0,217 ± 0,002 | 56,9 % ± 0,2 | 0,33 |
| E2 SMOTE-NC | **7 (test)** | 51,3 % ± 0,5 | 4,0 % | 0,194 ± 0,002 | 55,6 % ± 0,4 | 0,35 |

Statut : **mesuré**, moyenne ± écart-type sur 5 graines.

| Autre mesure | Valeur | Statut |
|---|---|---|
| Alertes sur le mois 6 (modèle de l'API) | 6 105, dont 12,6 % de vraies fraudes (dossier : 6 090 et 12,5 %) | mesuré |
| p95 de `/score`, 2 000 demandes, Docker sur PC | 49 ms (mois 6) et 84 ms (mois 7) ; objectif 500 ms | mesuré |
| `/explain`, 30 alertes factices, 3 mesures, GitHub 4 vCPU sans GPU | médiane 9 à 19 s, p95 **40 à 74 s** ; **cible de 15 s non atteinte** | mesuré |
| dont appels à Qwen 1.5B | p95 de 10 à 22 s | mesuré |
| dont appels à Mistral 7B (8 ou 9 alertes sur 30) | p95 de 35 à 59 s | mesuré |
| Premier essai, avant d'indiquer la règle des deux sens à Qwen | rejet de A 80 %, p95 77 s (autre mélange d'alertes) | mesuré |
| Charge de `/score`, 4 puis 16 clients | 132 req/s, p95 44 puis 155 ms, 0 erreur | mesuré |
| Énergie de `/explain` (kWh) | | **à mesurer** ; voir le banc d'essai de M4 |
| Règles de secours, mois 6 | 9,3 % des demandes en revue, 44,5 % des fraudes retrouvées | mesuré |

Chaque ligne de `experiments/results.csv` contient la graine, l'empreinte de la configuration et du
code, le commit, les versions et le statut.

## 6. Ce que fait chaque fichier

**API**

| Fichier | Rôle |
|---|---|
| `api/main.py` | crée l'application, mesure la latence de chaque requête |
| `api/schemas.py` | contrats Pydantic ; refuse champs inconnus, valeurs hors bornes et textes libres |
| `api/deps.py` | accès aux services et à la base (503 clair si la base est coupée) |
| `api/routers/score.py` | `POST /score` |
| `api/routers/explain.py` | `POST /explain` |
| `api/routers/generate.py` | `POST /generate` et `GET /generate/{dataset_id}` (suivi) |
| `api/routers/alertes.py` | `GET /alerts`, `GET /alerts/{id}`, notes de revue |
| `api/routers/exploitation.py` | `GET /health`, `GET /metrics`, `POST /ops/panne` |

**Détection**

| Fichier | Rôle |
|---|---|
| `src/banksynth/models/schema_baf.py` | les 30 variables, leur ordre et leurs catégories |
| `src/banksynth/models/detecteur.py` | LightGBM E1 / E2, top-5 SHAP, sauvegarde et chargement |
| `src/banksynth/evaluation/equite.py` | ratio des faux positifs par âge |
| `scripts/m3_entrainer.py` | toutes les étapes d'entraînement et de mesure |

**Exploitation** (`src/banksynth/ops/`)

| Fichier | Rôle |
|---|---|
| `services.py` | cœur de l'API : score, explication, santé, bascule |
| `tables.py`, `db.py` | les 7 tables SQLAlchemy, connexion PostgreSQL ou SQLite |
| `cascade.py` | interface et adaptateur vers la cascade de M4 |
| `cascade_stub.py` | **bouchon** de la cascade, pour les tests |
| `generation.py` | interface vers M2 et M1, avec **bouchons** |
| `gates_m1.py` | adaptateur vers les quality gates de M1 |
| `disjoncteur.py` | cesse d'appeler un service en panne |
| `regles_secours.py` | règles métier quand le modèle est en panne |
| `derive.py` | PSI et KS par variable |
| `monitoring.py` | latences, taux, indicateurs LLM, comparaison aux seuils |
| `config.py` | lit `configs/m3.yaml` et les variables d'environnement |

**Exploitation** : `docs/runbook.md` (incidents), `docs/readiness.md` (décision de mise en service),
`experiments/m3/preuves/` (charge, incident, rollback, logs, tableau de bord). L'API sert ce tableau de bord
sur `/dashboard`. `requirements-*.lock.txt` fige les versions exactes ; pour les mettre à jour :
`uv pip compile requirements-api.txt --universal --python-version 3.12 -o requirements-api.lock.txt`.

**Infrastructure** : `Dockerfile`, `docker-compose.yml`, `.env.example`, `scripts/sauvegarde_pg.sh`,
`.github/workflows/ci.yml`.

## 7. Brancher les autres parties

- **M4, cascade** : déjà branchée sur `banksynth.explain.cascade.run_case`. Rien à faire.
- **M4, interface** : la console React (`frontend/`) a son image Docker (`frontend/Dockerfile`, nginx qui
  relaie `/api/*` vers l'API) : `docker compose --profile interface up --build`, puis http://localhost:8501.
  Par défaut elle tourne sur ses données de démonstration (`VITE_DEMO=true`) ; le branchement sur les
  formats de l'API (`/alerts`, `/explain`) se fait dans `frontend/src/api.ts`.
- **M2, générateurs** : classe avec `generer(nom, n, graine, config) -> DataFrame`, puis
  `BANKSYNTH_GENERATEUR=module:Classe`.
- **M1, quality gates** : branchées avec `docker compose` (`src/banksynth/ops/gates_m1.py` appelle
  `synthetic/gates.py`). La référence est faite des 8 151 vraies fraudes des mois 0 à 5, en deux moitiés.
  Mets `Base.csv` dans `data/raw/` ou indique son dossier dans `BANKSYNTH_DOSSIER_DONNEES` ; sans lui, le
  verdict est `non_evalue`.
- **M2, E3 et E4** : ajoute tes lignes dans `experiments/results.csv`. Nos scripts ne remplacent que E1
  et E2.

### Restaurer une sauvegarde

`docker compose up` crée un `pg_dump` au démarrage puis toutes les 24 h dans `sauvegardes/` (7 gardés).
La restauration **remplace** le contenu actuel de la base :

```powershell
docker compose exec sauvegarde sh -c 'pg_restore --clean --if-exists -d banksynth $(ls -1t /sauvegardes/*.dump | head -1)'
```

Les sauvegardes sont sur la même machine que la base : copie-les ailleurs pour survivre à une panne de
disque.

## 8. Choix faits sans te demander

1. **SMOTE-NC au lieu de SMOTE simple** : BAF a 5 variables catégorielles, qu'on ne peut pas interpoler.
2. **Hyperparamètres** choisis sur le mois 6, graine 0, communs à E1 et E2. La grille a été élargie une
   fois après un premier essai. Le ratio SMOTE a sa propre recherche.
3. **SHAP calculé par LightGBM** (`pred_contrib`) : c'est TreeSHAP exact, sans dépendance de plus.
4. **Règles de secours** : l'âge, le revenu et l'emploi en sont exclus. Les poids sont une hypothèse
   métier ; seul le seuil est calé sur le mois 6. Les « 10 % en revue manuelle » sont les demandes les
   plus risquées selon ces règles, pas un tirage au hasard.
5. **Toute alerte est une revue humaine** : l'API n'a aucune action de blocage ou d'acceptation.
6. **Catégorie du cas pour la cascade** : le vérificateur de M4 lit une catégorie et une réponse
   attendue, qui n'existent que dans le jeu de test. Pour une vraie alerte, l'adaptateur les déduit
   (SHAP absent, facteurs dans les deux sens, poids proches). À valider avec M4.
7. **Contrôle ajouté** : si l'explication nomme une variable BAF absente du top-5, l'API s'abstient.
   Le vérificateur de M4 a besoin de la demande complète pour ce contrôle, et l'API ne la stocke pas.
8. **KS** : le dossier ne donne pas de seuil. J'ai pris 0,1 (hypothèse), dans `configs/m3.yaml`.
9. **Tables identiques au dossier.** Deux ajouts à discuter en équipe : le texte de l'explication et la
   question de l'analyste ne sont pas stockés, ce qui manque pour un audit complet.
10. **pandas < 3** : avec pandas 3, `data/load.py` (M1) ne reconnaît plus les colonnes de texte.
11. **Pas d'authentification sur l'API** : POC local, ports liés à `127.0.0.1`. À ajouter avant toute
    ouverture sur un réseau.
12. **Un seul processus API** : latences, dérive et disjoncteurs sont en mémoire.

## 9. Ce qu'il te reste à faire

1. **Décider avec M4 d'un calcul de l'explication en arrière-plan** : le p95 de `/explain` va de 40 à 74 s
   pour une cible de 15 s (voir `docs/readiness.md`). Le VPS est **optionnel** : les consignes ECE
   n'imposent ni achat cloud ni déploiement public. Son guide reste dans `docs/deploiement_vps.md`.
2. **Relire le code** et `docs/M3_explication.md` : tu dois pouvoir tout défendre à l'oral.
3. **Voir avec M1 la règle « aucune catégorie absente »** : les gates rejettent parfois de **vraies**
   fraudes. Sur 3 découpages des fraudes réelles (2 717 lignes, mesuré), 2 sont rejetés : une catégorie
   rare manque (`housing_status=BG`, `payment_type=AE`), et une fois la distance de confidentialité passe
   juste sous la référence (2,775 contre 2,812). Un générateur parfait pourrait donc être rejeté.
4. **Prévenir M1** : le taux de fraude du mois 6 est de 1,34 % (pas 1,1 %) et le rappel de 53 % (pas
   64 %). Les 64 %, 107 760 demandes et 14 224 fraudes par an du dossier sont à recalculer.
5. **H1 est tranchée (M2)** : rejetée. Sur le mois 7, TabDDPM fait −0,13 point ± 1,26 face à notre E1.
   M2 retrouve exactement notre E1 (51,9 %, PR-AUC 0,217) ; **sans pondération** (E1a), il obtient 54,9 % et
   0,219. Voir `docs/M3_explication.md`, section 1.
6. **Voir avec M4** : la déduction de catégorie (section 8, point 6), l'énergie (`llm_calls.kwh` est vide)
   et le format attendu par l'interface.
7. **`/generate`** garde un générateur bouchon : les vrais générateurs de M2 tournent hors ligne
   (`scripts/run_j1.py`), et aucun jeu n'est accepté par toutes les gates.
8. **Ne pas relancer** `m3_entrainer.py test` après un changement du modèle.
