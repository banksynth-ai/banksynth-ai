"""Schéma BAF : les 30 variables d'entrée, leur type et les modalités autorisées.

Source unique utilisée par l'entraînement, l'API et le monitoring : l'ordre des colonnes et le
codage des catégories sont donc identiques partout (sinon LightGBM donnerait de faux scores).
"""

from __future__ import annotations

import pandas as pd

CIBLE = "fraud_bool"
MOIS = "month"
AGE = "customer_age"

CATEGORIES: dict[str, list[str]] = {
    "payment_type": ["AA", "AB", "AC", "AD", "AE"],
    "employment_status": ["CA", "CB", "CC", "CD", "CE", "CF", "CG"],
    "housing_status": ["BA", "BB", "BC", "BD", "BE", "BF", "BG"],
    "source": ["INTERNET", "TELEAPP"],
    "device_os": ["linux", "macintosh", "other", "windows", "x11"],
}

VARIABLES: list[str] = [
    "income", "name_email_similarity", "prev_address_months_count", "current_address_months_count",
    "customer_age", "days_since_request", "intended_balcon_amount", "payment_type", "zip_count_4w",
    "velocity_6h", "velocity_24h", "velocity_4w", "bank_branch_count_8w",
    "date_of_birth_distinct_emails_4w", "employment_status", "credit_risk_score", "email_is_free",
    "housing_status", "phone_home_valid", "phone_mobile_valid", "bank_months_count",
    "has_other_cards", "proposed_credit_limit", "foreign_request", "source",
    "session_length_in_minutes", "device_os", "keep_alive_session", "device_distinct_emails_8w",
    "device_fraud_count",
]
NUMERIQUES: list[str] = [v for v in VARIABLES if v not in CATEGORIES]


def preparer(df: pd.DataFrame) -> pd.DataFrame:
    """Garde les 30 variables, dans l'ordre, avec des types et des catégories figés."""
    manquantes = [v for v in VARIABLES if v not in df.columns]
    if manquantes:
        raise ValueError(f"Colonnes BAF manquantes : {manquantes}")
    sortie = {}
    for v in VARIABLES:
        if v in CATEGORIES:
            valeurs = df[v].astype(str)
            inconnues = set(valeurs.unique()) - set(CATEGORIES[v])
            if inconnues:
                raise ValueError(f"Modalités inconnues pour {v} : {sorted(inconnues)}")
            sortie[v] = pd.Categorical(valeurs, categories=CATEGORIES[v])
        else:
            sortie[v] = df[v].astype("float64").to_numpy()
    return pd.DataFrame(sortie, index=df.index)
