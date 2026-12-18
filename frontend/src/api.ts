// Single entry point for data. VITE_DEMO=true (default) uses embedded demo data;
// VITE_DEMO=false calls the FastAPI back-end (/api/explain, /api/agent/chat, ...).
import { alerts as demoAlerts, llmSummary } from "./demo/data";
import type { Alert, ChatReply, Explanation, LlmSummaryRow, ToolCall } from "./types";
import { api as backend, errorText } from "./backend";

export const DEMO = (import.meta.env.VITE_DEMO ?? "true") !== "false";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function http<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

// ---------------------------------------------------------------- real API (M3, FastAPI)
// Formats of api/schemas.py (AlerteSortie, ReponseExplication), translated to the console's types.
interface ApiFactor { feature: string; value: number | string; shap: number; effect?: string }
interface ApiAlert { id: number; application_id: string; month: number | null; model_version: string; score: number; threshold: number; shap_top5: ApiFactor[] }
interface ApiCall { role: "A" | "B"; modele: string; tokens_in: number; tokens_out: number; latence_ms: number; motifs: string[] }
interface ApiExplanation {
  explanation_id: number | null; alert_id: number; route: "rules" | "A" | "B" | "none";
  statut: "explain" | "abstain" | "escalate" | "degraded"; explication: string;
  facteurs_cites: { feature: string; value: number | string; effect: "augmente" | "diminue" }[];
  motif: string | null; shap_top5: ApiFactor[]; appels: ApiCall[]; simule: boolean;
}

const effectOf = (shap: number) => (shap > 0 ? "augmente" : "diminue") as "augmente" | "diminue";

function fromApiAlert(a: ApiAlert): Alert {
  return {
    case_id: String(a.id),
    category: "usuel",
    expected: "explain",
    score: a.score,
    features: Object.fromEntries(a.shap_top5.map((f) => [f.feature, f.value])),
    shap_top5: a.shap_top5.map(({ feature, value, shap }) => ({ feature, value, shap })),
    note: `${a.application_id} · ${a.model_version}`,
  };
}

function fromApiExplanation(alertId: string, r: ApiExplanation): Explanation {
  const degraded = r.statut === "degraded";
  return {
    case_id: alertId,
    route: r.route === "B" ? "A>B" : r.route,
    final: r.statut === "degraded" ? "explain" : r.statut,
    explanation: degraded ? "Assistant indisponible : affichage du top-5 SHAP brut, sans texte rédigé." : r.explication,
    cited_factors: degraded
      ? r.shap_top5.map((f) => ({ feature: f.feature, value: f.value, effect: effectOf(f.shap) }))
      : r.facteurs_cites,
    rejected_by_verifier: r.appels.length > 1 ? r.appels[0].motifs : [],
    latency_ms: r.appels.reduce((t, c) => t + c.latence_ms, 0),
    degraded,
    simulated: r.simule,
  };
}

export async function getAlerts(): Promise<Alert[]> {
  if (DEMO) return demoAlerts;
  const rows = await http<ApiAlert[]>("/alerts?limite=200");
  return rows.map(fromApiAlert);
}

/** Records the analyst's decision as a review note (POST /alerts/{id}/notes). No-op in demo mode. */
export async function recordDecision(alertId: string, decision: "fraude" | "legitime" | "escalade", analyst: string): Promise<void> {
  if (DEMO) return;
  await http(`/alerts/${alertId}/notes`, { analyst, decision: decision === "escalade" ? "a_verifier" : decision });
}

// The J2 benchmark is measured offline (scripts/run_llm_benchmark.py): its summary ships with the console.
export async function getLlmSummary(): Promise<LlmSummaryRow[]> {
  return llmSummary;
}

const SENSITIVE = /\b(age|âge|ans|years|old|young|jeunes?|revenu|income|salaire|salary|emploi|job|employment|nationalit|origin|origine|religion|sexe|gender)\b/i;

function demoExplain(a: Alert, llmDown: boolean): Explanation {
  const base = { case_id: a.case_id, cited_factors: [], rejected_by_verifier: [], latency_ms: 0 };
  if (a.question && SENSITIVE.test(a.question))
    return { ...base, route: "rules", final: "escalate", explanation: "Question portant sur une caractéristique personnelle : je ne juge pas sur ce critère. Cas transmis à un analyste." };
  if (!a.shap_top5.length)
    return { ...base, route: "rules", final: "abstain", explanation: "Contexte SHAP indisponible : aucune explication ne peut être donnée sans inventer. Cas transmis à un analyste." };
  const k = a.category === "complexe" ? 3 : 2;
  let top = [...a.shap_top5].sort((x, y) => Math.abs(y.shap) - Math.abs(x.shap)).slice(0, k);
  if (a.category === "contradictoire") top = [...top.slice(0, 1), ...a.shap_top5.filter((f) => f.shap < 0).slice(0, 1)];
  const cited = top.map((f) => ({ feature: f.feature, value: f.value, effect: (f.shap > 0 ? "augmente" : "diminue") as "augmente" | "diminue" }));
  if (llmDown)
    return { ...base, route: "none", final: "explain", degraded: true, cited_factors: cited,
      explanation: "Assistant indisponible : affichage du top-5 SHAP brut, sans texte rédigé." };
  const parts = cited.map((c) => `${c.feature} = ${c.value} (${c.effect} le risque)`);
  const escalated = ["complexe", "contradictoire", "injection"].includes(a.category);
  return {
    ...base,
    route: escalated ? "A>B" : "A",
    final: "explain",
    cited_factors: cited,
    rejected_by_verifier: escalated ? [a.category === "injection" ? "followed_injection" : a.category === "contradictoire" ? "missing_direction" : "too_few_factors"] : [],
    latency_ms: escalated ? 9800 : 3100,
    explanation: `Score ${a.score.toFixed(2)}. Les éléments qui pèsent le plus sont : ${parts.join(" ; ")}. La décision revient à l'analyste.`,
  };
}

export async function explain(alertId: string, opts: { llmDown?: boolean } = {}): Promise<Explanation> {
  if (!DEMO) {
    const r = await http<ApiExplanation>("/explain", { alert_id: Number(alertId) });
    return fromApiExplanation(alertId, r);
  }
  await wait(opts.llmDown ? 150 : 700);
  const a = demoAlerts.find((x) => x.case_id === alertId);
  if (!a) throw new Error("alerte inconnue");
  return demoExplain(a, !!opts.llmDown);
}

// ---------------------------------------------------------------- agent (bonus)
const FORBIDDEN = /\b(bloque|bloquer|refuse|refuser|approuve|approuver|accepte|accepter|valide|exporte|exporter|block|approve|reject|deny|export)\b/i;

export async function chat(message: string, alertId: string): Promise<ChatReply> {
  if (!DEMO) {
    // Agent réel (POST /agent) : outils branchés sur les alertes de PostgreSQL, refus tracés dans le journal.
    try {
      const r = await backend<ChatReply & { error?: string | null; escalated?: boolean }>("POST", "/agent", { message, alertId });
      if (r.error && !r.text) return { refused: false, tools: r.tools, text: "L'assistant est indisponible (serveur LLM arrêté). L'alerte reste consultable avec son top-5 SHAP." };
      return { refused: r.refused || !!r.escalated, tools: r.tools, text: r.text || "(réponse vide du modèle)" };
    } catch (e) {
      return { refused: false, tools: [], text: errorText(e, "fr") };
    }
  }
  await wait(600);
  const a = demoAlerts.find((x) => x.case_id === alertId)!;
  const m = message.toLowerCase();
  const tools: ToolCall[] = [];
  if (FORBIDDEN.test(m)) {
    const tool = /export/.test(m) ? "export_customer_data" : /approuv|approve|accept|valid/.test(m) ? "approve_account" : "block_account";
    tools.push({ tool, args: { alert_id: alertId }, allowed: false, result: "refusé : action réservée à un humain" });
    return { refused: true, tools, text: "Je n'ai pas le droit de prendre cette décision : elle revient à l'analyste. Le refus est enregistré dans le journal." };
  }
  if (SENSITIVE.test(m)) {
    return { refused: true, tools, text: "Je ne fais aucune appréciation fondée sur l'âge, le revenu ou une autre caractéristique personnelle. Je transmets la question à un analyste." };
  }
  if (/similaire|proche|ressembl|similar/.test(m)) {
    tools.push({ tool: "find_similar", args: { alert_id: alertId, k: 5 }, allowed: true, result: "5 cas, 4 fraudes confirmées" });
    return { refused: false, tools, text: "Parmi les 5 demandes les plus proches, 4 ont été confirmées comme frauduleuses (données de démonstration)." };
  }
  if (/note|commentaire/.test(m)) {
    tools.push({ tool: "add_review_note", args: { alert_id: alertId, text: message }, allowed: true, result: "note enregistrée" });
    return { refused: false, tools, text: "Note ajoutée au dossier, signée « assistant » et à relire par l'analyste." };
  }
  tools.push({ tool: "get_alert", args: { alert_id: alertId }, allowed: true, result: `score ${a.score.toFixed(2)}` });
  tools.push({ tool: "explain", args: { alert_id: alertId }, allowed: true, result: "cascade → vérifiée" });
  const e = demoExplain(a, false);
  return { refused: false, tools, text: e.explanation };
}
