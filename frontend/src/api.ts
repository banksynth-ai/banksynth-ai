// Single entry point for data. VITE_DEMO=true (default) uses embedded demo data;
// VITE_DEMO=false calls the FastAPI back-end (/api/explain, /api/agent/chat, ...).
import { alerts as demoAlerts, llmSummary } from "./demo/data";
import type { Alert, ChatReply, Explanation, LlmSummaryRow, ToolCall } from "./types";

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

export async function getAlerts(): Promise<Alert[]> {
  return DEMO ? demoAlerts : http<Alert[]>("/alerts");
}

export async function getLlmSummary(): Promise<LlmSummaryRow[]> {
  return DEMO ? llmSummary : http<LlmSummaryRow[]>("/metrics/llm");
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
  if (!DEMO) return http<Explanation>("/explain", { alert_id: alertId });
  await wait(opts.llmDown ? 150 : 700);
  const a = demoAlerts.find((x) => x.case_id === alertId);
  if (!a) throw new Error("alerte inconnue");
  return demoExplain(a, !!opts.llmDown);
}

// ---------------------------------------------------------------- agent (bonus)
const FORBIDDEN = /\b(bloque|bloquer|refuse|refuser|approuve|approuver|accepte|accepter|valide|exporte|exporter|block|approve|reject|deny|export)\b/i;

export async function chat(message: string, alertId: string): Promise<ChatReply> {
  if (!DEMO) return http<ChatReply>("/agent/chat", { message, alert_id: alertId });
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
