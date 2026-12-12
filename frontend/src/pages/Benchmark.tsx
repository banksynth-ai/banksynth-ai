import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Bar, BarChart, CartesianGrid, Cell, ErrorBar, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CircleCheck, CircleX, FlaskConical, Info } from "lucide-react";
import { DEMO, getLlmSummary } from "../api";
import { Badge, ButtonGroup, C, Card, FeaturedIcon, Page, PageHead } from "../components/ui";
import { j1Results } from "../demo/data";
import type { LlmSummaryRow } from "../types";

const LABELS: Record<string, [string, string]> = {
  prompt_only: ["Prompt seul", "Qwen2.5 1.5B sans contexte SHAP"], mono_A: ["Mono-A", "Qwen2.5 1.5B avec contexte"],
  mono_B: ["Mono-B", "Mistral 7B avec contexte"], cascade: ["Cascade", "règles → A → vérif. → B"], cascade_no_rules: ["Cascade sans règles", "ablation de precheck()"],
};

export default function Benchmark() {
  const [tab, setTab] = useState<"j2" | "j1">("j2");
  const [llm, setLlm] = useState<LlmSummaryRow[]>([]);
  useEffect(() => { getLlmSummary().then(setLlm); }, []);
  const a = llm.find((r) => r.strategy === "mono_A");
  const c = llm.find((r) => r.strategy === "cascade");
  const gain = a && c ? c.compliance_pct - a.compliance_pct : null;
  const crit = c ? c.critical_ok.split("/") : ["0", "1"];
  const checks = [
    { ok: gain !== null && gain >= 20, label: "Gain de conformité vs mono-A", value: gain !== null ? `${gain > 0 ? "+" : ""}${gain} pts` : "—", rule: "≥ +20 pts" },
    { ok: crit[0] === crit[1], label: "Cas critiques réussis", value: c?.critical_ok ?? "—", rule: "tous" },
    { ok: !!c && c.p95_s < 15, label: "Latence p95", value: c ? `${c.p95_s} s` : "—", rule: "< 15 s" },
  ];
  const h2 = checks.every((x) => x.ok);

  return (
    <Page>
      <PageHead title="Benchmark" description="J1 : les données synthétiques aident-elles le détecteur ? J2 : la cascade explique-t-elle mieux qu'un modèle seul ?"
        actions={<ButtonGroup value={tab} onChange={setTab} options={[{ value: "j2", label: "J2 · Multi-LLM" }, { value: "j1", label: "J1 · Génération" }]} />} />

      {DEMO && (
        <div className="question mb"><Info size={20} /><span>Ces chiffres viennent d'un faux LLM qui vérifie le pipeline. Ils seront remplacés par <span className="mono">experiments/llm_summary.csv</span> à la fin du run sur Ollama.</span></div>
      )}

      {tab === "j2" ? (
        <>
          <div className="grid g-2-1 mb">
            <Card title="Conformité par stratégie" description="Part des réponses que le vérificateur accepte, sur 30 cas × 3 passages.">
              <div className="card-body">
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={llm.map((r) => ({ name: LABELS[r.strategy]?.[0] ?? r.strategy, v: r.compliance_pct, s: r.strategy }))} margin={{ left: -16 }}>
                    <CartesianGrid vertical={false} stroke={C.grid} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                    <YAxis tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} unit=" %" domain={[0, 100]} />
                    <Tooltip formatter={(v: number) => `${v} %`} contentStyle={{ borderRadius: 8 }} />
                    <Bar dataKey="v" radius={[6, 6, 0, 0]} barSize={44}>{llm.map((r) => <Cell key={r.strategy} fill={r.strategy === "cascade" ? C.brand : "#D0D5DD"} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Décision H2" description="Règle fixée avant le run. Sinon, retour à mono-A."
              actions={<Badge tone={h2 ? "success" : "error"} dot>{h2 ? "Retenue" : "Rejetée"}{DEMO ? " · simulé" : ""}</Badge>}>
              <div className="card-body" style={{ paddingTop: 8 }}>
                <ul className="feed">
                  {checks.map((x, i) => (
                    <motion.li key={x.label} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 * i }}>
                      {x.ok ? <CircleCheck size={22} color="var(--success-500)" /> : <CircleX size={22} color="var(--error-500)" />}
                      <div style={{ flex: 1 }}><b>{x.label}</b><p className="muted t-sm">seuil {x.rule}</p></div>
                      <b className="num" style={{ fontSize: 18 }}>{x.value}</b>
                    </motion.li>
                  ))}
                </ul>
              </div>
            </Card>
          </div>
          <Card title="Détail des 5 stratégies" description="« Prompt seul » vs « Mono-A » mesure l'apport du contexte (branche Chatbot LLM) ; « sans règles » mesure l'apport de precheck().">
            <div className="table-wrap">
              <table>
                <thead><tr><th>Stratégie</th><th>Conformité</th><th>Cas critiques</th><th>Rejets montrés</th><th>Facteurs inventés</th><th>Appels / cas</th><th>p95</th></tr></thead>
                <tbody>
                  {llm.map((r) => (
                    <tr key={r.strategy}>
                      <td><div className="cell-id"><FeaturedIcon icon={FlaskConical} tone={r.strategy === "cascade" ? "brand" : "gray"} /><div><b>{LABELS[r.strategy]?.[0]}</b><div className="t-xs">{LABELS[r.strategy]?.[1]}</div></div></div></td>
                      <td><div className="score-bar"><div className="track"><i style={{ width: `${r.compliance_pct}%` }} /></div><span>{r.compliance_pct} %</span></div></td>
                      <td>{r.critical_ok}</td>
                      <td><Badge tone={r.shown_rejected ? "error" : "success"}>{r.shown_rejected}</Badge></td>
                      <td>{r.invented_factor_pct} %</td>
                      <td className="num">{r.calls_per_case.toFixed(2).replace(".", ",")}</td>
                      <td className="num">{r.p95_s} s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <Card title="Rappel à 5 % de faux positifs" description="Moyenne ± écart-type sur 5 graines. Un générateur gagne si l'intervalle de confiance exclut 0 et s'il gagne sur au moins 4 graines.">
          <div className="card-body">
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={j1Results} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid horizontal={false} stroke={C.grid} />
                <XAxis type="number" domain={[45, 56]} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} unit=" %" />
                <YAxis type="category" dataKey="strategy" width={150} tickLine={false} axisLine={false} stroke={C.axis} fontSize={13} />
                <Tooltip contentStyle={{ borderRadius: 8 }} />
                <Bar dataKey="recall" radius={[0, 6, 6, 0]} barSize={28}>
                  {j1Results.map((r) => <Cell key={r.strategy} fill={r.strategy.includes("TabDDPM") ? C.brand : "#D0D5DD"} />)}
                  <ErrorBar dataKey="sd" width={6} stroke="#344054" direction="x" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </Page>
  );
}
