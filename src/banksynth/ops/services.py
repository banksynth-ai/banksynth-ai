"""Cœur de l'API : score, explication, santé et bascule en mode dégradé.

Cette classe ne dépend pas de FastAPI : elle se teste sans serveur HTTP.
"""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.exc import SQLAlchemyError

from banksynth.models.detecteur import Detecteur
from banksynth.models.schema_baf import CATEGORIES, VARIABLES
from banksynth.ops.cascade import (
    AppelLLM,
    CascadeM4,
    ServeurLLMIndisponible,
    ServiceExplication,
)
from banksynth.ops.cascade_stub import CascadeStub
from banksynth.ops.config import Parametres
from banksynth.ops.db import base_disponible, creer_moteur, creer_tables, fabrique_sessions
from banksynth.ops.disjoncteur import CircuitOuvert, Disjoncteur
from banksynth.ops.monitoring import (
    JournalAlertes,
    Mesures,
    comparer_aux_seuils,
    indicateurs_llm,
)
from banksynth.ops.regles_secours import ReglesSecours
from banksynth.ops.tables import Alert, Explanation, LlmCall

journal = logging.getLogger("banksynth.api")

# Demande neutre, utilisée seulement pour vérifier que le modèle répond.
SONDE: dict[str, Any] = {v: CATEGORIES[v][0] if v in CATEGORIES else 0.0 for v in VARIABLES}


class DetecteurAbsent(RuntimeError):
    """Aucun artefact de modèle n'est chargé."""


@dataclass
class ResultatScore:
    alert_id: int | None
    score: float
    seuil: float
    alerte: bool
    shap_top5: list[dict[str, Any]]
    version: str
    mode: str  # normal | degrade
    revue_manuelle: bool
    regles: list[str] = field(default_factory=list)
    enregistre: bool = True


@dataclass
class ExplicationAlerte:
    explanation_id: int | None
    alert_id: int
    route: str
    statut: str
    explication: str
    facteurs: list[dict[str, Any]]
    motif: str | None
    shap_top5: list[dict[str, Any]]
    appels: list[AppelLLM]
    simule: bool


class Services:
    def __init__(self, parametres: Parametres, cascade: ServiceExplication | None = None) -> None:
        cfg = parametres.cfg
        self.parametres = parametres
        self.moteur = creer_moteur(parametres.base_url)
        self.sessions = fabrique_sessions(self.moteur)
        self.mesures = Mesures(cfg["api"]["taille_fenetre"])
        self.journal_alertes = JournalAlertes()
        self.regles = ReglesSecours(cfg["regles_secours"])
        d = cfg["disjoncteur"]
        self.disj_detecteur = Disjoncteur("detecteur", d["echecs_max"], d["reouverture_s"])
        self.disj_llm = Disjoncteur("llm", d["echecs_max"], d["reouverture_s"])
        self.cascade = cascade or self._creer_cascade(cfg["explication"])
        self.detecteur: Detecteur | None = None
        self.base_ok = False
        self._tables_creees = False
        self._arret = threading.Event()
        self._fil: threading.Thread | None = None

    @staticmethod
    def _creer_cascade(e: dict[str, Any]) -> ServiceExplication:
        if e["mode"] == "stub":
            journal.warning("Cascade remplacée par un BOUCHON : explications factices")
            return CascadeStub()
        if e["mode"] != "m4":
            raise ValueError(f"explication.mode inconnu : {e['mode']}")
        return CascadeM4(e["ollama_url"], e["modele_a"], e["modele_b"], e["delai_max_s"])

    # ------------------------------------------------------------------ cycle de vie
    def demarrer(self) -> None:
        self.verifier_sante()
        intervalle = self.parametres.cfg["api"]["intervalle_sante_s"]
        if intervalle > 0:
            self._fil = threading.Thread(target=self._surveiller, args=(intervalle,), daemon=True)
            self._fil.start()

    def arreter(self) -> None:
        self._arret.set()
        if self._fil:
            self._fil.join(timeout=5)
        self.moteur.dispose()

    def _surveiller(self, intervalle: float) -> None:
        while not self._arret.wait(intervalle):
            try:
                self.verifier_sante()
                self.surveiller_seuils()
            except Exception:
                journal.exception("Contrôle de santé en échec")

    # ------------------------------------------------------------------ mesures et alertes
    def metriques(self) -> dict[str, Any]:
        cfg, mesures = self.parametres.cfg, self.mesures
        seuils = cfg["seuils"]
        n, taux = mesures.taux_alertes()
        reference = self.detecteur.reference if self.detecteur else None
        derive = mesures.derive(reference, seuils["min_observations"])
        try:
            with self.sessions() as session:
                llm = indicateurs_llm(session)
        except SQLAlchemyError:
            self.base_ok = False
            llm = None
        recentes = mesures.latences(cfg["api"]["fenetre_alertes_s"])
        return {
            "latences": mesures.latences(),
            "detection": {
                "demandes": n,
                "taux_alertes": None if taux is None else round(taux, 4),
                "scores_en_mode_degrade": mesures.scores_degrades,
                "ecritures_perdues": mesures.ecritures_perdues,
            },
            "llm": llm,
            "explications_degradees": mesures.explications_degradees,
            "derive": derive,
            "seuils": seuils,
            "alertes_monitoring": comparer_aux_seuils(seuils, recentes, (n, taux), derive, llm),
            "evenements": self.journal_alertes.evenements(),
        }

    def surveiller_seuils(self) -> None:
        """Ouvre ou ferme les alertes : services en panne et seuils dépassés."""
        pannes = [
            {"indicateur": f"service:{nom}", "valeur": 1, "seuil": 0,
             "action": "mode dégradé actif ; voir docs/runbook.md"}
            for nom, s in self.etat_sante()["services"].items() if s["etat"] != "ok"
        ]
        self.journal_alertes.actualiser(pannes + self.metriques()["alertes_monitoring"])

    # ------------------------------------------------------------------ santé
    def verifier_sante(self) -> None:
        """Contrôle de santé : ouvre ou referme les disjoncteurs sans attendre une requête."""
        self.base_ok = base_disponible(self.moteur)
        if self.base_ok and not self._tables_creees:
            creer_tables(self.moteur)
            self._tables_creees = True
        try:
            if self.detecteur is None:
                self.detecteur = Detecteur.charger(self.parametres.dossier_artefact)
                journal.info("Détecteur chargé : %s", self.detecteur.version)
            self.detecteur.predire(SONDE)
            self.disj_detecteur.succes()
        except Exception as erreur:
            journal.warning("Détecteur indisponible : %s", erreur)
            self.disj_detecteur.ouvrir()
        if self.cascade.disponible():
            self.disj_llm.succes()
        else:
            self.disj_llm.ouvrir()

    def etat_sante(self) -> dict[str, Any]:
        """État lu en mémoire : /health ne fait aucun appel réseau (objectif < 100 ms)."""
        etat_d, etat_l = self.disj_detecteur.etat, self.disj_llm.etat
        raisons = []
        if etat_d != "ferme":
            raisons.append("détecteur indisponible : règles de secours + revue manuelle")
        if etat_l != "ferme":
            raisons.append("serveur LLM indisponible : top-5 SHAP brut sans explication")
        if not self.base_ok:
            raisons.append("base indisponible : alertes non enregistrées")

        def service(disjoncteur: Disjoncteur, etat: str) -> dict[str, Any]:
            return {
                "etat": "ok" if etat == "ferme" else "panne",
                "disjoncteur": etat,
                "panne_simulee": disjoncteur.panne_simulee,
            }

        return {
            "statut": "degrade" if raisons else "ok",
            "mode_degrade": bool(raisons),
            "raisons": raisons,
            "services": {
                "detecteur": service(self.disj_detecteur, etat_d)
                | {"version": self.detecteur.version if self.detecteur else None},
                "llm": service(self.disj_llm, etat_l) | {
                    "simule": self.cascade.simule,
                    "modeles_manquants": self.cascade.modeles_manquants,
                },
                "base": {"etat": "ok" if self.base_ok else "panne"},
            },
        }

    def simuler_panne(self, composant: str, active: bool) -> None:
        disjoncteur = {"detecteur": self.disj_detecteur, "llm": self.disj_llm}[composant]
        disjoncteur.panne_simulee = active
        journal.warning("Panne simulée %s : %s", composant, "active" if active else "levée")

    # ------------------------------------------------------------------ score
    def scorer(
        self, demande: dict[str, Any], application_id: str, mois: int | None
    ) -> ResultatScore:
        try:
            resultat = self._scorer_modele(demande)
        except Exception as erreur:  # quel que soit le défaut du modèle, le service continue
            if not isinstance(erreur, CircuitOuvert):
                journal.warning("Échec du détecteur, règles de secours : %s", erreur)
            r = self.regles.evaluer(demande)
            resultat = ResultatScore(
                None, r.score, r.seuil, r.revue_manuelle, [], r.version, "degrade",
                r.revue_manuelle, r.regles_declenchees,
            )
        self.mesures.score(demande, resultat.alerte, resultat.mode == "degrade")
        if resultat.alerte:
            alerte = Alert(
                application_id=application_id, month=mois, model_version=resultat.version,
                score=resultat.score, threshold=resultat.seuil, shap_top5=resultat.shap_top5,
            )
            resultat.enregistre = self._enregistrer(alerte)
            resultat.alert_id = alerte.id if resultat.enregistre else None
        return resultat

    def _scorer_modele(self, demande: dict[str, Any]) -> ResultatScore:
        def predire():
            if self.detecteur is None:
                raise DetecteurAbsent("artefact non chargé")
            return self.detecteur, self.detecteur.predire(demande)

        detecteur, p = self.disj_detecteur.appeler(predire)
        # Toute alerte est revue par un analyste : le système ne bloque jamais un compte.
        return ResultatScore(
            None, p.score, detecteur.seuil, p.alerte, p.top5, detecteur.version, "normal", p.alerte
        )

    def _enregistrer(self, objet: Any) -> bool:
        """Une base en panne ne doit pas arrêter le score : la perte est comptée et visible."""
        try:
            with self.sessions.begin() as session:
                session.add(objet)
            return True
        except SQLAlchemyError as erreur:
            journal.error("Écriture perdue : %s", erreur)
            self.base_ok = False
            self.mesures.compter("ecritures_perdues")
            return False

    # ------------------------------------------------------------------ explication
    def expliquer(self, alerte: Alert, question: str | None) -> ExplicationAlerte:
        debut = time.perf_counter()
        try:
            r = self.disj_llm.appeler(
                lambda: self.cascade.expliquer(alerte.id, alerte.score, alerte.shap_top5, question)
            )
            route, statut, texte = r.route, r.statut, r.explication
            facteurs, motif, appels = r.facteurs, r.motif, r.appels
        except (CircuitOuvert, ServeurLLMIndisponible) as erreur:
            journal.warning("Explication dégradée : %s", erreur)
            self.mesures.compter("explications_degradees")
            route, statut, texte = "none", "degraded", ""
            facteurs, motif, appels = [], "llm_indisponible", []
        ligne = Explanation(
            alert_id=alerte.id, route=route, status=statut, reject_reason=motif,
            cited_factors=facteurs,
            calls=[
                LlmCall(
                    model=a.modele, version=a.version, tokens_in=a.tokens_in,
                    tokens_out=a.tokens_out, latency_ms=a.latence_ms, kwh=a.kwh,
                )
                for a in appels
            ],
        )
        enregistre = self._enregistrer(ligne)
        journal.info(
            "Explication alerte=%s route=%s statut=%s %.0f ms",
            alerte.id, route, statut, (time.perf_counter() - debut) * 1000,
        )
        return ExplicationAlerte(
            ligne.id if enregistre else None, alerte.id, route, statut, texte, facteurs, motif,
            alerte.shap_top5, appels, self.cascade.simule,
        )
