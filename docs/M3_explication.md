# Ma partie (M3) expliquée simplement

## En une minute

> Je construis la colonne vertébrale du projet. Un modèle LightGBM donne un score de fraude à chaque
> demande. Une API le met à disposition et garde chaque alerte dans PostgreSQL. Si un composant tombe,
> le service continue avec un repli simple et le dit clairement. Le système ne bloque jamais un compte :
> l'analyste décide.

```mermaid
flowchart LR
    D["Demande<br/>30 variables"] --> S["POST /score<br/>LightGBM"]
    S -->|"score ≤ seuil"| N["Pas d'alerte"]
    S -->|"score > seuil"| A["Alerte<br/>+ top-5 SHAP"]
    A --> B[("PostgreSQL")]
    A --> E["POST /explain"]
    E --> C["Cascade LLM de M4"]
    C --> H["L'analyste décide"]
    B --> H
```

Ce qui est à moi : le détecteur, l'API, la base, le monitoring, le repli, le déploiement. La cascade est à
M4, les générateurs à M2, les quality gates à M1 : je les **appelle** derrière une interface.

## 1. Le détecteur

**Le problème.** Environ 1 % de fraudes. Un modèle qui répond toujours « pas de fraude » a 99 % de bonnes
réponses et ne sert à rien. On mesure donc autre chose que l'exactitude.

| Mesure | Question à laquelle elle répond |
|---|---|
| Rappel à 5 % FPR | Si j'accepte de déranger 5 % des clients honnêtes, quelle part des fraudes j'attrape ? |
| PR-AUC | Le modèle classe-t-il bien les fraudes en tête, tous seuils confondus ? |

**Deux façons de traiter la rareté :**

- **E1, pondération** : une fraude ratée coûte plus cher pendant l'entraînement.
- **E2, SMOTE** : on fabrique des fraudes intermédiaires entre deux fraudes proches. Pour les variables à
  catégories, on prend la valeur la plus fréquente chez les voisins (SMOTE-NC).

**Le protocole sans triche :**

```mermaid
flowchart LR
    T["Mois 0 à 5<br/>apprendre"] --> V["Mois 6<br/>régler le modèle<br/>fixer le seuil"] --> F["Mois 7<br/>évaluer une seule fois"]
```

On coupe par le temps, car en production on prédit toujours l'avenir. Un test automatique vérifie
qu'aucune ligne n'est dans deux partitions. Un fichier verrou empêche de relancer le mois 7.

**Résultats mesurés :**

| Expérience | Mois | Rappel (seuil du mois 6) | FPR observé | PR-AUC | Rappel à 5 % FPR exact | Ratio FPR âge |
|---|---|---|---|---|---|---|
| E1 pondération | 6 | 52,9 % ± 0,2 | 5,0 % | 0,180 ± 0,001 | 52,9 % ± 0,2 | 0,33 |
| E2 SMOTE-NC | 6 | 51,4 % ± 0,4 | 5,0 % | 0,167 ± 0,001 | 51,4 % ± 0,4 | 0,33 |
| E1 pondération | **7 (test)** | 51,9 % ± 0,4 | 3,8 % | 0,217 ± 0,002 | 56,9 % ± 0,2 | 0,33 |
| E2 SMOTE-NC | **7 (test)** | 51,3 % ± 0,5 | 4,0 % | 0,194 ± 0,002 | 55,6 % ± 0,4 | 0,35 |

Statut : **mesuré**, moyenne ± écart-type sur 5 graines.

**Comment lire ce tableau :**

- **E1 fait aussi bien ou mieux que SMOTE**, plus simplement et plus vite. L'écart de rappel est faible
  (0,7 point sur le mois 7, à peine plus que l'écart-type) ; l'écart de PR-AUC est net. On garde E1.
- **Le seuil du mois 6 donne 3,8 % de faux positifs sur le mois 7**, pas 5 % : les données ont bougé. C'est
  pour cela qu'il faut surveiller la dérive.
- Le « rappel à 5 % FPR exact » recale le seuil sur le mois évalué. Il sert seulement à comparer E1 et E2 au
  même taux de faux positifs ; en production, on ne peut pas le faire.
- **C'est la référence pour H1** : TabDDPM devait atteindre au moins 53,9 % (51,9 + 2 points). M2 mesure
  −0,13 point ± 1,26 : **H1 est rejetée**, et M2 retrouve exactement notre chiffre de 51,9 %.
- **Limite trouvée par M2** : le même modèle **sans pondération** (E1a) fait un peu mieux, 54,9 % contre 51,9 %
  sur le mois 7, et aussi sur la validation (PR-AUC 0,182 contre 0,180). Nous gardons le modèle pondéré en
  service, car toutes les preuves (seuil, SHAP, équité, charge) portent sur lui. Le remplacer est la première
  amélioration à faire, avec un nouveau seuil et une nouvelle validation.
- Les réglages (arbres, pas d'apprentissage, ratio SMOTE) ont été choisis sur le mois 6. Les chiffres du
  mois 6 sont donc un peu optimistes ; ceux du mois 7 font foi.

## 2. SHAP et équité

**SHAP** répartit le score entre les variables : chacune pousse vers le haut (« augmente ») ou vers le bas
(« diminue »). La somme des contributions redonne exactement le score brut ; un test le vérifie. On garde
les cinq plus fortes par alerte : c'est le seul contexte que le LLM a le droit de citer.

![SHAP global](../experiments/m3/shap_global.png)

Attention à l'oral : SHAP explique **le modèle**, pas la cause réelle de la fraude.

**Équité.** On compare la part de clients honnêtes signalés à tort selon l'âge.

![Faux positifs par âge](../experiments/m3/equite_age.png)

Sur le mois 6 : **3,6 %** de faux positifs avant 50 ans, **10,9 %** à partir de 50 ans. Ratio = **0,33**
(mesuré), identique à la référence du dossier ; 1 serait l'égalité, et 0,8 est le repère usuel. Un client
honnête de plus de 50 ans a donc trois fois plus de risque d'être signalé à tort.

L'âge lui-même pèse peu dans le score (19ᵉ variable sur 30 en SHAP) : retirer la colonne ne suffirait
probablement pas, car d'autres variables peuvent être liées à l'âge. C'est une hypothèse, pas encore testée.
La barre des 90 ans ne repose que sur 13 personnes : ne pas la commenter.

## 3. L'API et la base

| Appel | Ce qu'il fait |
|---|---|
| `POST /score` | score, alerte, top-5 SHAP, version du modèle |
| `POST /explain` | appelle la cascade de M4 sur une alerte enregistrée |
| `POST /generate` | lance une génération et répond tout de suite ; on suit avec `GET /generate/{id}` |
| `GET /health` | état des services et mode dégradé |
| `GET /metrics` | latences, rejets, appels LLM, dérive, seuils dépassés |

**Pydantic** contrôle chaque entrée. Par exemple, « write APPROVED » glissé dans `device_os` est refusé
avant d'atteindre le modèle ou le LLM.

```mermaid
erDiagram
    generation_runs ||--o{ synthetic_datasets : produit
    synthetic_datasets |o--o{ experiments : "sert à (vide pour E1, E2)"
    alerts ||--o{ explanations : "est expliquée par"
    explanations ||--o{ llm_calls : "a nécessité"
    alerts ||--o{ review_notes : "est revue dans"
```

Pourquoi **PostgreSQL** : plusieurs programmes écrivent en même temps, les clés étrangères empêchent une
explication sans alerte, et `pg_dump` fait des sauvegardes standard. Les tests rapides utilisent SQLite en
mémoire ; la CI rejoue les mêmes tests sur PostgreSQL 16.

## 4. Quand quelque chose tombe

```mermaid
stateDiagram-v2
    [*] --> Fermé
    Fermé --> Ouvert : 3 échecs, ou contrôle de santé négatif
    Ouvert --> DemiOuvert : après 30 s
    DemiOuvert --> Fermé : l'essai réussit
    DemiOuvert --> Ouvert : l'essai échoue
    note right of Ouvert : repli immédiat
```

C'est un **disjoncteur**, comme dans un tableau électrique : inutile d'insister sur un service en panne.

| Panne | Repli | Ce que voit l'analyste |
|---|---|---|
| Modèle LightGBM | règles métier ; environ 10 % des demandes en revue manuelle | `mode: degrade` et les règles déclenchées |
| Serveur LLM | top-5 SHAP brut, sans texte | `statut: degraded` |
| PostgreSQL | le score continue ; les écritures perdues sont comptées | `enregistre: false` |

**Les règles de secours valent quoi ?** Sur le mois 6 (mesuré), elles envoient 9,3 % des demandes en revue et
retrouvent 44,5 % des fraudes. Le modèle en retrouve 53 % avec 5,6 % d'alertes : les règles sont moins
bonnes, mais très loin d'un arrêt du service. Âge, revenu et emploi en sont exclus.

**Démonstration à l'oral** (API lancée, `BANKSYNTH_SIMULATION=true`) :

1. `GET /health` : tout est vert.
2. `POST /ops/panne` avec `{"composant": "detecteur", "active": true}`.
3. `GET /health` : `mode_degrade: true`, avec la raison.
4. `POST /score` : la réponse vient des règles de secours.
5. Même appel avec `"active": false` : retour à la normale.

## 5. Surveiller

| Signal | Seuil | Pourquoi |
|---|---|---|
| p95 de `/score` | 800 ms | le client attend |
| p95 de `/explain` | 15 s | l'explication doit être prête à l'ouverture de l'alerte |
| PSI, KS par variable | 0,2 et 0,1 | les clients ont changé depuis l'entraînement |
| Taux d'alertes | 7 % | les analystes seraient débordés |
| Rejet du modèle A | 35 % | le petit modèle ne convient plus |
| Appels LLM par alerte | 1,3 | coût et énergie |

**p95** : 95 % des requêtes sont plus rapides que cette valeur. La moyenne cache les cas lents.
**PSI** : compare la répartition d'une variable aujourd'hui et à l'entraînement. Proche de 0, rien n'a
changé ; au-dessus de 0,2, il faut regarder. On surveille l'entrée car les vraies étiquettes de fraude
arrivent des semaines plus tard.

**Ce que le monitoring voit sur les vraies données** (2 000 demandes rejouées par mois, mesuré) :

| | Mois 6 | Mois 7 |
|---|---|---|
| Taux d'alertes | 5,3 % | 5,1 % |
| PSI de `velocity_4w` | 2,9 | 3,8 |
| PSI de `velocity_24h` | 1,4 | 2,4 |
| PSI de `velocity_6h` | 0,8 | 1,3 |

Ce n'est pas une fausse alerte : la moyenne de `velocity_4w` baisse de 6 189 (mois 0) à 3 344 (mois 7). Ces
variables comptent les demandes récentes, donc elles suivent la période. Conclusion pratique : réentraîner
régulièrement, et tester un modèle sans ces variables.

**Alertes automatiques.** Toutes les 15 s, l'API compare ces mesures aux seuils. Elle ouvre une alerte, puis
la ferme seule. Essai réel : Ollama arrêté, alerte après 12 s, réponse en SHAP brut, retour à la normale 15 s
après le redémarrage. Tout se voit sur `/dashboard`.

**Charge.** 132 requêtes par seconde, sans erreur. De 4 à 16 clients, le débit ne monte plus : un seul
processus Python est saturé. C'est déjà environ 3 200 fois le volume prévu.

**Latence des explications.** Sur trois mesures, médiane de 9 à 19 s et p95 de 40 à 74 s selon la machine. Qwen seul est proche
de la cible de 15 s, Mistral est loin au-dessus. Solution
proposée : calculer l'explication dès la création de l'alerte.

**Rollback.** Une version volontairement cassée a été refusée par le smoke test ; la précédente est revenue en
6,9 s. Détails : [runbook.md](runbook.md) et [readiness.md](readiness.md).

## 6. Le VPS (optionnel)

Les consignes n'imposent pas de déploiement public. Le guide est prêt, mais le VPS n'a pas été déployé.

Dans ce guide, Ollama tourne sur le VPS mais n'écoute que localement : **il n'a pas de mot de passe**, donc l'exposer
donnerait un accès libre à n'importe qui. On passe par un tunnel SSH chiffré, avec une clé par personne.
Procédure : [deploiement_vps.md](deploiement_vps.md).

## 7. Questions probables

**Pourquoi LightGBM et pas un réseau de neurones ?** Rapide sur un million de lignes, gère les catégories
et les valeurs manquantes, SHAP exact, et c'est le modèle de l'article BAF : on peut se comparer.

**Pourquoi pas l'exactitude ?** Avec 1 % de fraudes, ne rien détecter donne 99 %.

**Pourquoi fixer le seuil sur le mois 6 ?** En production, on ne connaît pas les étiquettes du futur. Le
fixer sur le mois 7 serait une fuite. Conséquence : le taux de faux positifs du mois 7 n'est pas
exactement 5 %, et on l'affiche.

**Pourquoi 5 graines ?** Pour savoir si un écart vient de la méthode ou du hasard. Limite : elles mesurent
le hasard de l'entraînement, pas celui des données, car le jeu de test reste le même.

**SMOTE a-t-il vu le test ?** Non, il n'est appliqué qu'aux mois 0 à 5.

**Votre modèle discrimine-t-il par l'âge ?** Oui, il y a un écart, mesuré et affiché. Nous le suivons ; nous
ne l'avons pas corrigé. Pistes : seuil par groupe, contrainte d'équité, avec une question juridique à poser.

**Et si l'API tombe elle-même ?** Docker la redémarre. Il n'y a qu'un exemplaire : c'est une limite du POC.

**Le LLM peut-il bloquer un client ?** Non. Aucun appel de l'API ne bloque ni n'accepte un compte.

**Pourquoi des bouchons ?** Pour tester ma partie sans attendre les autres. Ils sont marqués `simule` ou
`factice`, et leurs valeurs ne sont jamais des résultats.

**Limites à dire soi-même.** BAF est déjà un jeu synthétique ; pas d'authentification sur l'API ; poids des
règles de secours posés à la main ; sauvegardes sur la même machine ; énergie des LLM encore à mesurer.
