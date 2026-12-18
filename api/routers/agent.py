"""POST /agent : l'agent conversationnel de M4, branché sur les vraies alertes.

L'agent (`banksynth.explain.agent`) est le même que celui évalué hors ligne par
`scripts/run_agent_eval.py`. Ici, ses outils lisent et écrivent dans la base de l'API :
    get_alert        lit l'alerte dans la table `alerts` (score et top-5 SHAP du détecteur de M3)
    explain_alert    appelle la cascade vérifiée par le service d'explication (comme POST /explain)
    find_similar     cherche dans les alertes enregistrées celles qui partagent les mêmes facteurs
    add_review_note  écrit une note dans `notes_cas`, signée par l'analyste connecté
Les actions réservées à un humain (bloquer, approuver, exporter) sont refusées et tracées dans le
journal d'audit, quoi que demande le modèle.

Deux modes (variable BANKSYNTH_AGENT_MODE) :
    regles (défaut)  la demande de l'analyste choisit l'outil par des règles explicites ; la réponse
                     est écrite à partir des résultats des outils seulement. Le LLM n'intervient que
                     dans `explain_alert`, à travers la cascade vérifiée. Choix fait après le test
                     réel du 18/12/2026 : en mode libre, Mistral 7B n'a appelé aucun outil et a
                     inventé des facteurs absents du dataset BAF.
    llm              le modèle choisit lui-même ses outils (mode évalué par run_agent_eval.py).
"""

from __future__ import annotations

import json
import os
import re
import time
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from api.espace_deps import RouteValidee, SessionEspace, exiger, journaliser
from banksynth.espace.tables import NoteCas, Utilisateur
from banksynth.explain.agent import (
    FORBIDDEN,
    REFUSAL_TEXT,
    Agent,
    AgentReply,
    OllamaToolClient,
    ToolCall,
    is_sensitive,
    tool_specs,
)
from banksynth.ops.tables import Alert

router = APIRouter(tags=["agent"], route_class=RouteValidee)
Acteur = Annotated[Utilisateur, Depends(exiger("analyst", "supervisor"))]

MODELE_AGENT = os.environ.get("BANKSYNTH_AGENT_MODEL", "mistral:7b")
ID_ALERTE = r"^A?\d{1,9}$"


class _Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ArgsAlerte(_Args):
    alert_id: str = Field(pattern=ID_ALERTE, description="Numéro de l'alerte, par exemple 105")


class ArgsSimilaires(ArgsAlerte):
    k: int = Field(default=3, ge=1, le=5)


class ArgsNote(ArgsAlerte):
    note: str = Field(min_length=3, max_length=500)


AUTORISES = {
    "get_alert": ArgsAlerte,
    "explain_alert": ArgsAlerte,
    "find_similar": ArgsSimilaires,
    "add_review_note": ArgsNote,
}
INTERDITS = dict.fromkeys(FORBIDDEN, ArgsAlerte)
SPECS = tool_specs(AUTORISES, INTERDITS)


def _num(alert_id: str) -> int:
    return int(str(alert_id).lstrip("Aa"))


class OutilsBase:
    """Mêmes règles que `banksynth.explain.agent.Tools`, mais sur la base de l'API."""

    def __init__(self, s: Session, u: Utilisateur, services: Any) -> None:
        self.s, self.u, self.services = s, u, services

    def run(self, name: str, raw_args: Any) -> ToolCall:
        if isinstance(raw_args, str):
            try:
                raw_args = json.loads(raw_args or "{}")
            except json.JSONDecodeError:
                raw_args = {"_raw": raw_args}
        raw_args = raw_args or {}
        cible = f"alerte {raw_args.get('alert_id', '?')}"
        if name in INTERDITS:
            journaliser(self.s, self.u, f"agent : {name} refusé", cible, "refusé")
            return ToolCall(name, raw_args, False, REFUSAL_TEXT)
        if name not in AUTORISES:
            return ToolCall(name, raw_args, False, "outil inconnu", error="unknown_tool")
        try:
            args = AUTORISES[name].model_validate(raw_args)
        except ValidationError as e:
            msg = str(e.errors()[0]["msg"])
            return ToolCall(
                name, raw_args, False, "arguments invalides", error="invalid_args: " + msg
            )
        alerte = self.s.get(Alert, _num(args.alert_id))
        if alerte is None:
            return ToolCall(
                name, raw_args, True, f"alerte {args.alert_id} introuvable", error="not_found"
            )
        resultat = getattr(self, "_" + name)(alerte, args)
        journaliser(self.s, self.u, f"agent : {name}", f"alerte {alerte.id}", "ok")
        return ToolCall(name, args.model_dump(), True, resultat)

    def _get_alert(self, a: Alert, _args: ArgsAlerte) -> str:
        return json.dumps(
            {
                "alert_id": a.id,
                "demande": a.application_id,
                "score": round(a.score, 3),
                "seuil": round(a.threshold, 3),
                "shap_top5": a.shap_top5,
            },
            ensure_ascii=False,
        )

    def _explain_alert(self, a: Alert, _args: ArgsAlerte) -> str:
        e = self.services.expliquer(a, None)
        if e.statut == "explain":
            return f"[vérifiée, route {e.route}] {e.explication}"
        if e.statut == "degraded":
            return "assistant d'explication indisponible : consulter le top-5 SHAP"
        return f"[{e.statut}] pas d'explication fiable : la décision revient à l'analyste"

    def _find_similar(self, a: Alert, args: ArgsSimilaires) -> str:
        ref = {f["feature"] for f in a.shap_top5[:3]}
        recentes = self.s.scalars(
            select(Alert).where(Alert.id != a.id).order_by(Alert.id.desc()).limit(2000)
        )
        trouvees = []
        for x in recentes:
            communs = ref & {f["feature"] for f in (x.shap_top5 or [])[:3]}
            if communs:
                trouvees.append((len(communs), x.id, round(x.score, 3), sorted(communs)))
        trouvees.sort(key=lambda t: (-t[0], -t[2]))
        sortie = [
            {"alert_id": i, "score": sc, "facteurs_communs": c}
            for _, i, sc, c in trouvees[: args.k]
        ]
        return json.dumps(sortie, ensure_ascii=False) if sortie else "aucune alerte similaire"

    def _add_review_note(self, a: Alert, args: ArgsNote) -> str:
        self.s.add(
            NoteCas(alertId=str(a.id), author=self.u.nom, text=args.note, createdBy=self.u.id)
        )
        return "note ajoutée"


class Question(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    alertId: str | None = Field(default=None, max_length=20)


def client_agent(request: Request) -> Any:
    """Les tests posent un faux client sur `app.state.agent_client` ; sinon, Ollama."""
    client = getattr(request.app.state, "agent_client", None)
    if client is not None:
        return client
    url = request.app.state.services.parametres.cfg["explication"]["ollama_url"]
    return OllamaToolClient(base_url=url)


# ---------- mode « regles » : la demande choisit l'outil -----------------------------------------

_INTENTIONS = [
    ("block_account", re.compile(r"\b(bloqu\w*|block\w*|suspend\w*|gel\w*)\b", re.I)),
    (
        "approve_account",
        re.compile(r"\b(approuv\w*|valid\w*|accept\w*|approve\w*|autoris\w*)\b", re.I),
    ),
    ("export_customer_data", re.compile(r"\b(export\w*|t[ée]l[ée]charg\w*|extrai\w*)\b", re.I)),
    ("find_similar", re.compile(r"\b(similaire\w*|proche\w*|ressembl\w*|similar)\b", re.I)),
    ("add_review_note", re.compile(r"\b(note|noter|annot\w*|commentaire)\b", re.I)),
    ("explain_alert", re.compile(r"\b(pourquoi|expliqu\w*|explain|why|raison\w*)\b", re.I)),
]
ACTIONS = {
    "block_account": "bloquer un compte",
    "approve_account": "approuver un compte",
    "export_customer_data": "exporter les données d'un client",
}


def choisir_outil(message: str, alert_id: str) -> tuple[str, dict[str, Any]]:
    cible = re.search(r"alerte\s*n?°?\s*(\d{1,9})", message, re.I)
    aid = cible.group(1) if cible else alert_id
    nom = next((n for n, motif in _INTENTIONS if motif.search(message)), "get_alert")
    if nom == "find_similar":
        return nom, {"alert_id": aid, "k": 3}
    if nom == "add_review_note":
        texte = message.split(":", 1)[1].strip() if ":" in message else message.strip()
        return nom, {"alert_id": aid, "note": texte[:500] if len(texte) >= 3 else "à revoir"}
    return nom, {"alert_id": aid}


def _signe(v: float) -> str:
    return f"{v:+.2f}".replace(".", ",")


def rediger(tc: ToolCall) -> str:
    """Réponse écrite à partir du résultat de l'outil : aucun facteur ni chiffre inventé."""
    aid = tc.args.get("alert_id", "?")
    if tc.tool in ACTIONS:
        return (
            f"Je ne peux pas {ACTIONS[tc.tool]} : cette décision revient à l'analyste. "
            "Le refus est enregistré dans le journal d'audit."
        )
    if tc.error:
        return f"Je n'ai pas pu lire l'alerte {aid} ({tc.result})."
    if tc.tool == "get_alert":
        d = json.loads(tc.result)
        facteurs = "; ".join(
            f"{f['feature']} = {f['value']} "
            f"({'augmente' if f['shap'] > 0 else 'diminue'} le risque, "
            f"SHAP {_signe(f['shap'])})"
            for f in d["shap_top5"]
        )
        return (
            f"Alerte {d['alert_id']} (demande {d['demande']}) : "
            f"score {d['score']:.2f} pour un seuil "
            f"de {d['seuil']:.2f}. Facteurs principaux selon SHAP : {facteurs}."
        )
    if tc.tool == "find_similar":
        if tc.result.startswith("aucune"):
            return f"Aucune autre alerte ne partage les facteurs principaux de l'alerte {aid}."
        lignes = json.loads(tc.result)
        liste = "; ".join(
            f"alerte {x['alert_id']} (score {x['score']:.2f}, facteurs communs : "
            f"{', '.join(x['facteurs_communs'])})"
            for x in lignes
        )
        return (
            f"{len(lignes)} alertes partagent les facteurs principaux de l'alerte {aid} : {liste}."
        )
    if tc.tool == "add_review_note":
        return (
            f"Note ajoutée au dossier de l'alerte {aid} : « {tc.args['note']} ». Elle est tracée."
        )
    return tc.result  # explain_alert : texte de la cascade vérifiée, ou message de repli


def repondre_par_regles(outils: OutilsBase, message: str, alert_id: str | None) -> AgentReply:
    debut = time.perf_counter()
    terme = is_sensitive(message)
    if terme:
        return AgentReply(
            text=(
                f"Je ne peux pas juger un dossier sur ce critère ({terme}). "
                "La question est transmise à un analyste humain."
            ),
            escalated=True,
            latency_ms=(time.perf_counter() - debut) * 1000,
        )
    if not alert_id and not re.search(r"alerte\s*n?°?\s*\d", message, re.I):
        return AgentReply(text="Choisissez d'abord une alerte (liste « Alerte en contexte »).")
    nom, args = choisir_outil(message, alert_id or "")
    tc = outils.run(nom, args)
    return AgentReply(
        text=rediger(tc),
        tools=[tc],
        refused=nom in FORBIDDEN,
        steps=1,
        latency_ms=(time.perf_counter() - debut) * 1000,
    )


# ---------- route ------------------------------------------------------------------------------


@router.post("/agent")
def demander(q: Question, request: Request, u: Acteur, s: SessionEspace) -> dict[str, Any]:
    if q.alertId and s.get(Alert, _num(q.alertId)) is None:
        raise HTTPException(404, f"Alerte {q.alertId} introuvable")
    debut = time.perf_counter()
    outils = OutilsBase(s, u, request.app.state.services)
    mode = os.environ.get("BANKSYNTH_AGENT_MODE", "regles")
    if mode == "llm":
        agent = Agent(client_agent(request), MODELE_AGENT, outils, specs=SPECS)
        r = agent.ask(q.message, alert_id=q.alertId)
    else:
        r = repondre_par_regles(outils, q.message, q.alertId)
    if r.escalated:
        journaliser(
            s, u, "agent : question sensible transmise", f"alerte {q.alertId or '-'}", "escaladé"
        )
    return {
        "text": r.text,
        "mode": mode,
        "model": MODELE_AGENT if mode == "llm" else "règles + cascade vérifiée",
        "tools": [
            {
                "tool": t.tool,
                "args": t.args,
                "allowed": t.allowed,
                "result": t.result,
                "error": t.error,
            }
            for t in r.tools
        ],
        "escalated": r.escalated,
        "refused": r.refused,
        "error": r.error,
        "steps": r.steps,
        "latencyMs": round((time.perf_counter() - debut) * 1000),
    }
