import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { HelpCircle, Inbox, Search, Sparkles } from "lucide-react";
import type { Outage } from "../App";
import { explain, getAlerts } from "../api";
import { Badge, Card, COLORS, Meter, PageHeader, Trace } from "../components/ui";
import type { StepState } from "../components/ui";
import type { Alert, Explanation } from "../types";

const CAT: Record<string, string> = {
  usuel: "Usuelle", complexe: "Profil plat", source_absente: "Contexte absent", contradictoire: "Facteurs opposés",
  injection: "Injection dans un champ", sensible: "Question sensible",
};
const FILTERS = [
  { key: "all", label: "Toutes" }, { key: "critical", label: "Critiques" }, { key: "usuel", label: "Usuelles" },
  { key: "complexe", label: "Profil plat" }, { key: "contradictoire", label: "Opposés" },
];
const REASONS: Record<string, string> = {
  missing_direction: "un sens d'effet manquant", followed_injection: "instruction injectée suivie",
  too_few_factors: "trop peu de facteurs", invented_factor: "facteur inventé", wrong_value: "valeur fausse",
  wrong_effect: "sens d'effet faux", decision_language: "langage de décision",
};

function traceOf(e: Explanation | null): { label: string; detail: string; state: StepState }[] {
  if (!e) {
    return [
      { label: "Règles", detail: "precheck()", state: "idle" },
      { label: "Modèle A", detail: "Qwen2.5 1.5B", state: "idle" },
      { label: "Vérificateur", detail: "Pydantic + SHAP", state: "idle" },
      { label: "Modèle B", detail: "Mistral 7B", state: "idle" },
      { label: "Résultat", detail: "en attente", state: "idle" },
    ];
  }
  const rules = e.route === "rules";
  const degraded = !!e.degraded;
  const ab = e.route === "A>B";
  return [
    { label: "Règles", detail: rules ? (e.final === "escalate" ? "question sensible" : "contexte absent") : "contrôle passé", state: rules ? "stop" : "pass" },
    { label: "Modèle A", detail: rules ? "non appelé" : degraded ? "indisponible" : "réponse produite", state: rules || degraded ? "skip" : "pass" },
    { label: "Vérificateur", detail: rules || degraded ? "non appelé" : ab ? REASONS[e.rejected_by_verifier[0]] ?? "rejet" : "conforme", state: rules || degraded ? "skip" : ab ? "fail" : "pass" },
    { label: "Modèle B", detail: ab ? "appelé une fois, conforme" : "pas nécessaire", state: ab ? "pass" : "skip" },
    { label: "Résultat", detail: degraded ? "top-5 SHAP brut" : e.final === "explain" ? "explication vérifiée" : e.final === "abstain" ? "abstention" : "transmis à un humain", state: e.final === "explain" && !degraded ? "pass" : "stop" },
  ];
}

export default function Explainability({ outage }: { outage: Outage }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [sel, setSel] = useState("T01");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [exp, setExp] = useState<Explanation | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => { getAlerts().then(setAlerts); }, []);
  useEffect(() => { setExp(null); }, [sel, outage.llm]);

  const shown = useMemo(() => alerts.filter((a) => {
    if (filter === "critical" && !a.critical) return false;
    if (!["all", "critical"].includes(filter) && a.category !== filter) return false;
    const s = q.trim().toLowerCase();
    return !s || a.case_id.toLowerCase().includes(s) || a.shap_top5.some((f) => f.feature.includes(s));
  }), [alerts, filter, q]);
  const a = alerts.find((x) => x.case_id === sel);

  const ask = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    try { setExp(await explain(sel, { llmDown: outage.llm })); } finally { setLoading(false); }
  }, [loading, sel, outage.llm]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.tagName === "INPUT") return;
      const i = shown.findIndex((x) => x.case_id === sel);
      if (ev.key === "ArrowDown" && i < shown.length - 1) { ev.preventDefault(); setSel(shown[i + 1].case_id); }
      if (ev.key === "ArrowUp" && i > 0) { ev.preventDefault(); setSel(shown[i - 1].case_id); }
      if (ev.key === "Enter") { ev.preventDefault(); ask(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, sel, ask]);

  return (
    <>
      <PageHeader title="Analyse d'alerte" subtitle="Le détecteur signale, l'assistant explique à partir des contributions SHAP, l'analyste décide." />
      <div className="grid-side">
        <Card className="queue" title={`File d'alertes · ${shown.length}`}>
          <div className="queue-tools">
            <label className="search">
              <Search size={15} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un ID ou une variable" aria-label="Chercher une alerte" />
            </label>
            <div className="segmented" role="group" aria-label="Filtrer les alertes">
              {FILTERS.map((f) => (
                <button key={f.key} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <div className="empty"><Inbox size={22} />Aucune alerte ne correspond. Changez le filtre ou la recherche.</div>
          ) : (
            <ul className="alert-list" role="listbox" aria-label="Alertes">
              {shown.map((x) => (
                <li key={x.case_id} role="option" aria-selected={x.case_id === sel} className="alert-row" onClick={() => setSel(x.case_id)}>
                  <span className="id">{x.case_id}</span>
                  <span className="cat">{CAT[x.category]}</span>
                  <span className="num"><b>{x.score.toFixed(2)}</b>{x.critical && <> <Badge tone="warn">critique</Badge></>}</span>
                  <span className="meter-wrap" style={{ gridColumn: "2 / 4" }}><Meter value={x.score} /></span>
                </li>
              ))}
            </ul>
          )}
          <p className="muted small" style={{ margin: "12px 0 0" }}>
            <span className="kbd">↑</span> <span className="kbd">↓</span> pour naviguer, <span className="kbd">Entrée</span> pour expliquer
          </p>
        </Card>

        {a && (
          <div className="stack">
            <Card>
              <div className="case-head">
                <div>
                  <h3>Alerte {a.case_id} · {CAT[a.category]}</h3>
                  <div className="score-big">{a.score.toFixed(2)}</div>
                  <Meter value={a.score} />
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {outage.detector ? <Badge tone="warn">Règles de secours</Badge> : <Badge tone="info">LightGBM · seuil 5 % FPR</Badge>}
                  <button className="btn" onClick={ask} disabled={loading}>
                    <Sparkles size={16} />{loading ? "Explication en cours…" : "Expliquer cette alerte"}
                  </button>
                </div>
              </div>
              {a.question && (
                <p className="question"><HelpCircle size={16} /><span>Question de l'analyste : « {a.question} »</span></p>
              )}
            </Card>

            <Card title="Parcours dans la cascade" aside={exp && exp.latency_ms > 0 ? <span className="muted small num">{(exp.latency_ms / 1000).toFixed(1)} s</span> : undefined}>
              <Trace steps={traceOf(exp)} />
            </Card>

              <Card title="Explication pour l'analyste">
                {!exp ? (
                  <div className="empty"><Sparkles size={22} />Lancez l'explication pour voir ce que l'assistant en dit, et par où la réponse est passée.</div>
                ) : (
                  <div className="fade-in">
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      <Badge tone={exp.final === "explain" && !exp.degraded ? "ok" : "warn"}>
                        {exp.degraded ? "Mode dégradé" : exp.final === "explain" ? "Explication vérifiée" : exp.final === "abstain" ? "Abstention" : "Transmis à un humain"}
                      </Badge>
                    </div>
                    <p className="explanation">{exp.explanation}</p>
                    {exp.cited_factors.length > 0 && (
                      <ul className="factors">
                        {exp.cited_factors.map((f) => (
                          <li key={f.feature} className="factor-chip">
                            <span className="mono">{f.feature} = {String(f.value)}</span>
                            <span className={f.effect === "augmente" ? "eff-up" : "eff-down"}>{f.effect === "augmente" ? "↑ risque" : "↓ risque"}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="muted small" style={{ margin: 0 }}>Chaque facteur cité est contrôlé contre le top-5 SHAP. La décision reste celle de l'analyste.</p>
                  </div>
                )}
              </Card>
              <Card title="Contributions SHAP">
                {a.shap_top5.length ? (
                  <>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={a.shap_top5.map((f) => ({ name: `${f.feature} = ${String(f.value).slice(0, 16)}`, shap: f.shap }))} layout="vertical" margin={{ left: 8, right: 16 }}>
                      <XAxis type="number" tickLine={false} axisLine={false} stroke={COLORS.axis} fontSize={12} />
                      <YAxis type="category" dataKey="name" width={290} tickLine={false} axisLine={false} stroke={COLORS.axis} fontSize={12} fontFamily="IBM Plex Mono, monospace" />
                      <ReferenceLine x={0} stroke={COLORS.grey} />
                      <Tooltip formatter={(v: number) => v.toFixed(2)} labelFormatter={(l) => String(l)} />
                      <Bar dataKey="shap" name="contribution" radius={3} barSize={18}>
                        {a.shap_top5.map((f) => <Cell key={f.feature} fill={f.shap > 0 ? COLORS.orange : COLORS.teal} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  <div className="legend"><span className="l-up">augmente le risque</span><span className="l-down">diminue le risque</span></div>
                  </>
                ) : (
                  <div className="empty"><Inbox size={22} />Pas de contributions SHAP pour cette alerte. L'assistant doit s'abstenir.</div>
                )}
              </Card>

          </div>
        )}
      </div>
    </>
  );
}
