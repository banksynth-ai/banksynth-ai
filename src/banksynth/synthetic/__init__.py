"""Synthetic data generators (week 2): GaussianCopula, CTGAN, TVAE via SDV.

Contract for every generator output, so the detection team can work in parallel:
- file: data/synthetic/<generator>_<ratio>_seed<n>.parquet
- same columns and dtypes as the training split
- only fraud rows (fraud_bool == 1) for augmentation experiments (E3),
  a full class mix for TSTR experiments (E4)
- trained on the TRAIN split only
"""
