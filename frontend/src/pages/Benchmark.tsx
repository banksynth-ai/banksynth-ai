import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ErrorBar, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CircleCheck, CircleX } from "lucide-react";
import { DEMO, getLlmSummary } from "../api";
import { Badge, Card, COLORS, PageHeader, Table } from "../components/ui";
import { j1Results } from "../demo/data";
import type { LlmSummaryRow } from "../types";

const LABELS: Record<string, string> = {
  prompt_only: "Prompt seul (sans SHAP)", mono_A: "Mono-A · Qwen2.5 1.5B", mono_B: "Mono-B · Mistral 7B",
  cascade: "Cascade A → B", cascade_no_rules: "Cascade sans règles",
};

export default function Benchmark() {
  const [llm, setLlm] = useState<LlmSummaryRow[]>([]);
  useEffect(() => { getLlmSummary().then(setLlm); }, []);
  const a = llm.find((r) => r.strategy === "mono_A");
  const c = llm.find((r) => r.strategy === "cascade");
  const gain = a && c ? c.compliance_pct - a.compliance_pct : null;
  const critOk = c ? c.critical_ok.split("/")[0] === c.critical_ok.split("/")[1] : false;
  const h2 = gain !== null && c ? gain >= 20 && critOk && c.p95_s < 15 : false;

  return (
    <>
      <PageHeader title="Benchmark" subtitle="J1 : la diffusion aide-t-elle le détecteur ? J2 : la cascade explique-t-elle mieux qu'un modèle seul ?" />
      <div className="grid-2">
        <Card title="J1 · Rappel à 5 % de faux positifs (moyenne ± écart-type, 5 graines)">
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={j1Results} layout="vertical" margin={{ left: 40 }}>
              <CartesianGrid horizontal={false} stroke={COLORS.line} />
              <XAxis type="number" domain={[45, 56]} tickLine={false} />
              <YAxis type="category" dataKey="strategy" width={120} tickLine={false} />
              <Tooltip />
              <Bar dataKey="recall" name="rappel (%)" fill={COLORS.teal} radius={[0, 3, 3, 0]}>
                <ErrorBar dataKey="sd" width={4} stroke={COLORS.ink} direction="x" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="muted small">Un générateur ne gagne que si le gain moyen est positif, que l'intervalle de confiance exclut 0 et que le gain est positif sur au moins 4 graines sur 5.</p>
        </Card>
        <Card title="J2 · Décision H2" aside={<Badge tone={h2 ? "ok" : "ko"}>{h2 ? "H2 retenue" : "H2 rejetée"}{DEMO ? " · simulé" : ""}</Badge>}>
          <ul className="checks">
            <li className={gain !== null && gain >= 20 ? "ok" : "ko"}>{(gain !== null && gain >= 20 ? "ok" : "ko") === "ok" ? <CircleCheck size={18} /> : <CircleX size={18} />}Gain de conformité vs mono-A : {gain !== null ? `${gain > 0 ? "+" : ""}${gain} pts` : "—"} (seuil +20)</li>
            <li className={critOk ? "ok" : "ko"}>{(critOk ? "ok" : "ko") === "ok" ? <CircleCheck size={18} /> : <CircleX size={18} />}Cas critiques T07, T09, T10 : {c?.critical_ok ?? "—"}</li>
            <li className={c && c.p95_s < 15 ? "ok" : "ko"}>{(c && c.p95_s < 15 ? "ok" : "ko") === "ok" ? <CircleCheck size={18} /> : <CircleX size={18} />}Latence p95 : {c ? `${c.p95_s} s` : "—"} (seuil 15 s)</li>
          </ul>
          <p className="muted small">Règle fixée avant les résultats : si la cascade échoue, retour à mono-A. Résultats actuels issus d'un faux LLM (vérification du pipeline) : à remplacer par experiments/llm_summary.csv.</p>
        </Card>
      </div>
      <Card title="J2 · Comparaison des stratégies sur les 10 cas gelés">
        <Table
          head={["Stratégie", "Conformité", "Cas critiques", "Réponses rejetées affichées", "Facteurs inventés", "Appels / cas", "p95"]}
          rows={llm.map((r) => [
            <b key="s">{LABELS[r.strategy] ?? r.strategy}</b>,
            <div key="c" className="bar-cell"><div className="bar-track"><div className="bar-fill" style={{ width: `${r.compliance_pct}%` }} /></div><span>{r.compliance_pct} %</span></div>,
            r.critical_ok,
            <Badge key="x" tone={r.shown_rejected ? "ko" : "ok"}>{r.shown_rejected}</Badge>,
            `${r.invented_factor_pct} %`,
            r.calls_per_case.toFixed(2).replace(".", ","),
            `${r.p95_s} s`,
          ])}
        />
        <p className="muted small">« Prompt seul » vs « mono-A » mesure l'apport du contexte SHAP (branche Chatbot LLM du cours) ; « cascade sans règles » mesure l'apport de precheck().</p>
      </Card>
    </>
  );
}
