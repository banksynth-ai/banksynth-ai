import { useEffect, useState } from "react";
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Outage } from "../App";
import { explain, getAlerts } from "../api";
import { Badge, Card, COLORS, PageHeader } from "../components/ui";
import type { Alert, Explanation } from "../types";

const CAT: Record<string, string> = {
  usuel: "usuel", complexe: "complexe", source_absente: "source absente", contradictoire: "contradictoire", injection: "injection", sensible: "question sensible",
};

export default function Explainability({ outage }: { outage: Outage }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [sel, setSel] = useState<string>("T01");
  const [exp, setExp] = useState<Explanation | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => { getAlerts().then(setAlerts); }, []);
  useEffect(() => { setExp(null); }, [sel]);
  const a = alerts.find((x) => x.case_id === sel);

  async function ask() {
    setLoading(true);
    try { setExp(await explain(sel, { llmDown: outage.llm })); } finally { setLoading(false); }
  }

  return (
    <>
      <PageHeader title="Analyse d'alerte" subtitle="Le détecteur signale ; l'assistant explique à partir du SHAP ; l'analyste décide" />
      <div className="grid-side">
        <Card title="File d'alertes">
          <ul className="alert-list">
            {alerts.map((x) => (
              <li key={x.case_id} className={x.case_id === sel ? "selected" : ""} onClick={() => setSel(x.case_id)}>
                <span className="mono">{x.case_id}</span>
                <span className="score">{x.score.toFixed(2)}</span>
                <span className="muted small">{CAT[x.category]}</span>
                {x.critical && <Badge tone="warn">critique</Badge>}
              </li>
            ))}
          </ul>
        </Card>
        {a && (
          <div className="stack">
            <Card title={`Alerte ${a.case_id} · score ${a.score.toFixed(2)}`} aside={outage.detector ? <Badge tone="warn">règles de secours</Badge> : <Badge tone="info">LightGBM</Badge>}>
              {a.question && <p className="question">Question de l'analyste : « {a.question} »</p>}
              {a.shap_top5.length ? (
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={a.shap_top5.map((f) => ({ name: `${f.feature} = ${String(f.value).slice(0, 18)}`, shap: f.shap }))} layout="vertical" margin={{ left: 30, right: 20 }}>
                    <XAxis type="number" tickLine={false} />
                    <YAxis type="category" dataKey="name" width={230} tickLine={false} tick={{ fontSize: 12 }} />
                    <ReferenceLine x={0} stroke={COLORS.grey} />
                    <Tooltip />
                    <Bar dataKey="shap" name="contribution SHAP">
                      {a.shap_top5.map((f) => <Cell key={f.feature} fill={f.shap > 0 ? COLORS.orange : COLORS.teal} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : <p className="muted">Aucune contribution SHAP disponible pour cette alerte.</p>}
              <button className="btn" onClick={ask} disabled={loading}>{loading ? "Explication en cours…" : "Demander une explication à l'assistant"}</button>
            </Card>
            {exp && (
              <Card title="Explication" aside={<span className="route">route : {exp.route === "rules" ? "règles (sans LLM)" : exp.route === "A>B" ? "A rejeté → B" : exp.route === "A" ? "A (Qwen2.5 1.5B)" : "aucune"}</span>}>
                <div className="tags">
                  <Badge tone={exp.final === "explain" ? "ok" : "warn"}>{exp.final === "explain" ? "explication vérifiée" : exp.final === "abstain" ? "abstention" : "escalade humaine"}</Badge>
                  {exp.rejected_by_verifier.map((r) => <Badge key={r} tone="ko">1er essai rejeté : {r}</Badge>)}
                  {exp.degraded && <Badge tone="warn">mode dégradé</Badge>}
                  {exp.latency_ms > 0 && <span className="muted small">{(exp.latency_ms / 1000).toFixed(1)} s</span>}
                </div>
                <p className="explanation">{exp.explanation}</p>
                {exp.cited_factors.length > 0 && (
                  <ul className="factors">
                    {exp.cited_factors.map((f) => (
                      <li key={f.feature}><span className="mono">{f.feature}</span> = {String(f.value)} <span className={f.effect === "augmente" ? "eff-up" : "eff-down"}>{f.effect} le risque</span></li>
                    ))}
                  </ul>
                )}
                <p className="muted small">Chaque facteur cité a été contrôlé par le vérificateur contre le top-5 SHAP. Décision : analyste.</p>
              </Card>
            )}
          </div>
        )}
      </div>
    </>
  );
}
