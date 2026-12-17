# Guide pour lancer M1 sur le PC d'un membre (EDA, gates)

Objectif : exécuter sur de vraies données ce qui ne peut pas tourner dans la sandbox (EDA, calibration des gates, validation d'un jeu synthétique). L'entraînement TabDDPM et la génération restent à la charge de la personne qui a le PC.

## 1. Préparer le dépôt
```bash
git clone https://github.com/banksynth-ai/banksynth-ai.git
cd banksynth-ai
git checkout m1-docs          # ou la branche de revue une fois fusionnée
python -m venv .venv
# Windows : .venv\Scripts\activate    |    Linux/macOS : source .venv/bin/activate
pip install -r requirements.txt
```

## 2. Placer les données
- Télécharger `Base.csv` (Kaggle, « Bank Account Fraud Dataset Suite », fichier `Base.csv`, 213 Mo ; l'archive contient `Base.csv`).
- Le mettre dans `data/raw/Base.csv` (le dossier `data/raw/` ne doit contenir que `.gitkeep` et ce fichier ; ne jamais le committer).

## 3. EDA
```bash
python scripts/prepare_data.py          # conversion en parquet (plus rapide) et taux par mois
python notebooks/01_eda.py              # produit docs/m1/eda_par_mois.csv
```
Noter les sorties : taux de fraude global (hypothèse 1,1 %), lignes par mois, découpage 0-5 / 6 / 7.

## 4. Tests
```bash
python -m pytest -q tests/test_gates.py     # doit donner 9 passed
```

## 5. Valider un jeu synthétique
```bash
python scripts/validate_synthetic.py \
  --synth data/synthetic/<fichier>.parquet \
  --out docs/m1/rapport_gates_<nom>.csv \
  --utility-with <rappels avec synthétique, une valeur par graine> \
  --utility-without <rappels sans synthétique, mêmes graines> \
  --equity-ratio <ratio FPR par âge, issu de M3>
```
Sans les trois dernières options, le verdict reste « REJETE ou incomplet » : c'est voulu.

## 6. Rendre le résultat
- Committer uniquement `docs/m1/` (rapports, `eda_par_mois.csv`) et le code modifié. Pas de données, pas de jeux synthétiques volumineux.
- Pousser sur une branche et ouvrir une PR vers `main` : la règle d'équipe impose une revue.
- Reporter les chiffres dans `docs/m1/checklist_chiffres.md` avec leur statut (mesuré si issu de cette exécution).
