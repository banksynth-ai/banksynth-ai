# Runbook M3 · que faire en cas d'incident

Complète le plan de continuité de M1. À lire en premier : `http://localhost:8000/dashboard`, qui affiche
l'état des services, les seuils dépassés et le journal des alertes.

L'API contrôle ses services toutes les 15 s. Elle ouvre une alerte, passe en mode dégradé, puis referme
l'alerte seule quand le service revient. Aucun mode dégradé ne bloque ni n'accepte un compte.

## Symptôme → diagnostic → action → vérification

| Symptôme | Diagnostic | Action | Vérification |
|---|---|---|---|
| Alerte `service:llm`, explications `degraded` | `curl http://localhost:11434/api/tags` ; `modeles_manquants` dans `/health` | Relancer Ollama ; `ollama pull qwen2.5:1.5b` | Alerte fermée en 15 s environ ; `/explain` répond `explain` |
| Alerte `service:base`, réponse `enregistre: false` | `docker compose ps postgres` ; `docker compose logs postgres` | `docker compose start postgres` | `python scripts/m3_smoke.py` ; regarder `ecritures_perdues` dans `/metrics` |
| Alerte `service:detecteur`, version `regles-secours-v1` | `docker compose logs api` ; dossier `artifacts/detecteur` complet ? | Revenir à la version précédente (ci-dessous) | `/score` répond `mode: normal` |
| `p95_explain_ms` dépassé | Part de la route B dans `/metrics` ; charge du serveur | Attendre ou arrêter les autres usages du serveur ; revoir le prompt si A est trop rejeté | p95 sous 15 s sur 5 minutes |
| `taux_alertes` > 7 % | Dérive ? Nouvelle version du modèle ? | Prévenir le métier ; ne pas changer le seuil sans validation sur un mois étiqueté | Taux sous 7 % |
| `psi` ou `ks` dépassé | Quelles variables ? Les `velocity_*` suivent la période | Analyser, puis réentraîner si le rappel baisse | Comparaison sur un mois étiqueté |
| API injoignable | `docker compose ps` ; `docker compose logs api` | `docker compose up -d` | `python scripts/m3_smoke.py` |

**Suivre une requête** : chaque réponse porte `X-Request-ID`. Cherche-le dans les logs :

```powershell
docker compose logs --no-log-prefix api | Select-String "IDENTIFIANT"
```

## Mettre à jour, et revenir en arrière

```powershell
docker build -t banksynth-api:v1.1 .
```

```powershell
.venv\Scripts\python scripts\m3_deployer.py v1.1
```

Le script remplace seulement l'API, lance le smoke test et **revient seul à la version précédente** s'il
échoue. Pour revenir en arrière à la main, déploie l'ancienne étiquette. La base n'est pas touchée : une
version qui change les tables demande une sauvegarde avant.

## Restaurer la base

La restauration **remplace** le contenu actuel (perte maximale : 24 h).

```powershell
docker compose exec sauvegarde sh -c 'pg_restore --clean --if-exists -d banksynth $(ls -1t /sauvegardes/*.dump | head -1)'
```

## Après l'incident

Noter : date, durée, impact, cause, action. Le journal des alertes est en mémoire et disparaît au
redémarrage de l'API ; les logs du conteneur gardent la trace tant qu'il n'est pas supprimé.
