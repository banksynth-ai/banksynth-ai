"""Disjoncteur : après plusieurs échecs, on cesse d'appeler un service en panne.

fermé (normal) --N échecs--> ouvert (repli direct) --délai--> demi-ouvert (un essai)
demi-ouvert --succès--> fermé ; demi-ouvert --échec--> ouvert
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from typing import TypeVar

T = TypeVar("T")


class CircuitOuvert(RuntimeError):
    """Le service est considéré en panne : utiliser le repli."""


class Disjoncteur:
    def __init__(
        self,
        nom: str,
        echecs_max: int = 3,
        reouverture_s: float = 30,
        horloge: Callable[[], float] = time.monotonic,
    ) -> None:
        self.nom, self.echecs_max, self.reouverture_s = nom, echecs_max, reouverture_s
        self._horloge = horloge
        self._verrou = threading.Lock()
        self._echecs = 0
        self._ouvert_depuis: float | None = None
        self._essai_en_cours = False
        self.panne_simulee = False

    @property
    def etat(self) -> str:
        with self._verrou:
            if self.panne_simulee:
                return "ouvert"
            if self._ouvert_depuis is None:
                return "ferme"
            ecoule = self._horloge() - self._ouvert_depuis
            return "demi_ouvert" if ecoule >= self.reouverture_s else "ouvert"

    def _autoriser(self) -> None:
        with self._verrou:
            if self.panne_simulee:
                raise CircuitOuvert(f"{self.nom} : panne simulée")
            if self._ouvert_depuis is None:
                return
            if self._horloge() - self._ouvert_depuis < self.reouverture_s or self._essai_en_cours:
                raise CircuitOuvert(f"{self.nom} : circuit ouvert")
            self._essai_en_cours = True  # un seul essai à la fois en demi-ouvert

    def succes(self) -> None:
        with self._verrou:
            self._echecs, self._ouvert_depuis, self._essai_en_cours = 0, None, False

    def echec(self) -> None:
        with self._verrou:
            self._echecs += 1
            if self._essai_en_cours or self._echecs >= self.echecs_max:
                self._ouvert_depuis = self._horloge()
            self._essai_en_cours = False

    def ouvrir(self) -> None:
        """Ouverture immédiate, décidée par le contrôle de santé."""
        with self._verrou:
            self._ouvert_depuis, self._essai_en_cours = self._horloge(), False

    def appeler(self, fonction: Callable[[], T]) -> T:
        self._autoriser()
        try:
            resultat = fonction()
        except Exception:
            self.echec()
            raise
        self.succes()
        return resultat
