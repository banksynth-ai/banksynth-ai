# %% [markdown]
# # 01 — EDA BAF (M1)
#
# Objectif (dossier, section 05, tâche 1) : volumes et fraudes par mois, taux de fraude réel
# (vérifier l'hypothèse de 1,1 %), valeurs manquantes, et confirmation du découpage 0-5 / 6 / 7.
#
# **Statut : non exécuté.** Il faut d'abord placer `data/raw/Base.csv` (voir README, « Get the data »).
# Les chiffres obtenus ici deviennent **mesurés** ; tout chiffre cité dans les rapports doit venir
# de la sortie de ce notebook.

# %%
from pathlib import Path

import pandas as pd

from banksynth.config import load_config, resolve
from banksynth.data.load import load_baf
from banksynth.data.split import temporal_split

cfg = load_config()
d = cfg["data"]
df = load_baf(resolve(d["raw_path"]))
print(f"{len(df):,} lignes, {df.shape[1]} colonnes")

# %% [markdown]
# ## 1. Taux de fraude global et par mois (hypothèse 1,1 %)

# %%
par_mois = df.groupby(d["time_column"])[d["target"]].agg(lignes="size", fraudes="sum")
par_mois["taux_fraude_%"] = (100 * par_mois["fraudes"] / par_mois["lignes"]).round(3)
print(par_mois.to_string())
print(f"\nTaux global : {100 * df[d['target']].mean():.3f} %  (hypothèse du dossier : 1,1 %)")

# %% [markdown]
# ## 2. Valeurs manquantes
# BAF utilise des codes spéciaux (ex. -1) pour l'absence de valeur sur certaines variables :
# à compter séparément, pas seulement `isna()`.

# %%
manquants = df.isna().mean().mul(100).round(3).sort_values(ascending=False)
print(manquants.head(15).to_string())
codes_speciaux = (df.select_dtypes("number") < 0).mean().mul(100).round(3)
print("\nPart de valeurs négatives (codes spéciaux possibles) :")
print(codes_speciaux[codes_speciaux > 0].to_string())

# %% [markdown]
# ## 3. Découpage temporel (dossier, section 06)
# Entraînement mois 0-5 · validation mois 6 · test mois 7 (une seule utilisation).

# %%
split = temporal_split(df, d["time_column"], d["train_months"], d["valid_months"],
                       d["test_months"], target=d["target"])
print(split.summary(d["target"]).to_string(index=False))

# %% [markdown]
# ## 4. Sortie
# Le tableau par mois est écrit dans `docs/m1/eda_par_mois.csv` pour le rapport.

# %%
sortie = Path("docs/m1/eda_par_mois.csv")
sortie.parent.mkdir(parents=True, exist_ok=True)
par_mois.to_csv(sortie)
print(f"écrit : {sortie}")
