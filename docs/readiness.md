# Décision de mise en service · partie M3

Scénario testé : **démonstration sur une seule machine** avec Docker Compose, sans ouverture publique.
Les consignes ECE (section 05) ne l'exigent pas. Mesures du 17/12/2026.

## Décision : GO sous conditions

La détection, les replis et le retour arrière fonctionnent. L'explication par LLM est correcte mais trop
lente sur processeur : la cible de 15 s n'est pas tenue pour les cas transmis à Mistral.

## Checklist

| Critère | Seuil | Résultat observé | Fenêtre | Preuve | Verdict |
|---|---|---|---|---|---|
| Succès de `/score` | ≥ 99,5 % | 100 % (15 878 requêtes) | 2 × 60 s | `charge.json` | ✅ |
| p95 de `/score`, 4 clients | < 500 ms | 44 ms | 60 s | `charge.json` | ✅ |
| p95 de `/score`, 16 clients | < 500 ms | 155 ms | 60 s | `charge.json` | ✅ |
| p95 de `/explain` | < 15 s | **40 à 74 s** (médiane 9 à 19 s) | 3 × 30 alertes | `explain_llm_repetitions.json` | ❌ |
| Rejet du modèle A | < 35 % | 27 à 30 % | 3 × 30 alertes | `explain_llm_repetitions.json` | ✅ |
| Appels LLM par alerte | ≤ 1,3 | 1,27 à 1,30 (à la limite) | 3 × 30 alertes | `explain_llm_repetitions.json` | ✅ |
| Détection d'une panne | < 1 min | 1,5 à 14,8 s | 3 pannes | `incident.json` | ✅ |
| Reprise après rétablissement | < 1 min | 14,8 à 15,3 s | 3 pannes | `incident.json` | ✅ |
| Rollback automatique | réussi, sans perte | 6,9 s, alertes conservées | 1 essai | `rollback.txt` | ✅ |
| Sauvegarde restaurée | données identiques | 211 alertes sur 211 | 1 essai | essai du 13/12, non archivé | ✅ |
| Équité par âge (ratio FPR) | ≥ 0,8 (repère usuel) | **0,33** | mois 6 | `equite_age.json` | ❌ |
| Authentification de `/score` et `/explain` | présente | **absente**, ports limités à `127.0.0.1` | — | `docker-compose.yml` | ⚠️ |

Les preuves sont dans `experiments/m3/` et `experiments/m3/preuves/`. Pour les refaire : onglet Actions du
dépôt, workflows « Preuves d'exploitation » et « Mesure LLM ». Le rollback a été cassé dans `main` le 17/12 par une
fusion (ligne `image:` perdue), puis réparé ; un test vérifie maintenant cette ligne.

Statut : **mesuré**, sur une machine GitHub (4 vCPU, 15 Go, sans GPU). Les demandes sont factices ; les
latences dépendent de la machine.

## Dimensionnement

- Volume du dossier : environ 148 demandes par heure (**hypothèse**), soit 0,04 par seconde.
- Débit maximal mesuré : **132 requêtes par seconde**, donc environ 3 200 fois le volume moyen (**calculé**).
- De 4 à 16 clients, le débit ne monte plus et la latence augmente : l'API est **saturée**. Elle utilise
  1,7 cœur sur 4, car elle n'a qu'un processus. PostgreSQL est presque inactif.
- Pour aller plus loin : plusieurs processus ou conteneurs. Il faudra d'abord sortir de la mémoire les
  latences, la dérive et les disjoncteurs (par exemple vers Redis ou Prometheus).
- Le vrai goulot est le LLM : environ 10 à 20 s par alerte simple, 40 à 75 s si Mistral intervient. À 5 % d'alertes,
  soit 7 à 8 par heure, une machine suffit (**calculé** : moins de 10 minutes de calcul par heure, même si Mistral intervient chaque fois).

## Trois actions restantes

1. **Calculer l'explication dès la création de l'alerte**, en arrière-plan : l'analyste la trouverait prête.
   C'est plus utile qu'une machine plus chère. À décider avec M4.
2. **Réduire le biais d'âge** ou faire accepter ce risque par écrit : essayer un seuil par groupe ou une
   contrainte d'équité, après avis juridique.
3. **Ajouter l'authentification** sur `/score` et `/explain` avant toute ouverture sur un réseau.
