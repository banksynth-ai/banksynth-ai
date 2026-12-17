"""Synthetic frauds (M2) and their quality gates (M1).

- schema.py       column roles and repair of generated rows to the exact BAF types and domain
- generators.py   one interface: SMOTE-NC, Gaussian Copula, CTGAN, TVAE (SDV), TabDDPM (ours)
- tabddpm.py      TabDDPM in PyTorch: Gaussian diffusion (numeric) + multinomial diffusion (categorical)
- toy_diffusion.py DDPM from scratch on two variables (notebooks/02_q_sample_maison.ipynb)
- quality.py      descriptive quality metrics used by the J1 benchmark (KS, TVD, C2ST, DCR...)
- gates.py        OFFICIAL quality gates of the dossier (M1), applied to every set by scripts/analyse_j1.py

Every generator learns on the TRAIN frauds only (months 0-5) and returns rows with the same
columns and dtypes as the training split. Synthetic sets go to data/synthetic/ (never versioned).
"""
