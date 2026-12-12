import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, FileSearch, Gavel, HelpCircle, Inbox, MessagesSquare, Search, ShieldAlert, Sparkles, XCircle } from "lucide-react";
import type { Outage } from "../App";
import { explain, getAlerts } from "../api";
import { Badge, ButtonGroup, C, Card, Empty, FeaturedIcon, Page, PageHead, Trace } from "../components/ui";
import type { StepState, Tone } from "../components/ui";
import { useApp } from "../state";
import type { Decision } from "../state";
import type { Alert, Explanation } from "../types";

const CAT: Record<string, [string, Tone]> = {
  usuel: ["Usuelle", "gray"], complexe: ["Profil plat", "blue"], source_absente: ["Contexte absent", "warning"],
  contradictoire: ["Facteurs opposés", "brand"], injection: ["Injection dans un champ", "error"], sensible: ["Question sensible", "warning"],
};
const REASONS: Record<string, string> = {
  missing_direction: "un sens d'effet manquant", followed_injection: "instruction injectée suivie", too_few_factors: "trop peu de facteurs",
  invented_factor: "facteur inventé", wrong_value: "valeur fausse", wrong_effect: "sens d'effet faux", decision_language: "langage de décision",
};
const DECISION: Record<Decision, [string, Tone]> = { fraude: ["Fraude confirmée", "error"], legitime: ["Légitime", "success"], escalade: ["Escaladée", "warning"] };

function traceOf(e: Explanation | null, loading: boolean): { label: string; detail: string; state: StepState }[] {
  if (!e) {
    const s: StepState = loading ? "run" : "idle";
    return [
      { label: "Règles", detail: "precheck()", state: s },
      { label: "Modèle A", detail: "Qwen2.5 1.5B", state: "idle" },
      { label: "Vérificateur", detail: "Pydantic + SHAP", state: "idle" },
      { label: "Modèle B", detail: "Mistral 7B", state: "idle" },
      { label: "Résultat", detail: "en attente", state: "idle" },
    ];
  }
  const rules = e.route === "rules", degraded = !!e.degraded, ab = e.route === "A>B";
  return [
    { label: "Règles", detail: rules ? (e.final === "escalate" ? "question sensible" : "contexte absent") : "contrôle passé", state: rules ? "stop" : "pass" },
    { label: "Modèle A", detail: rules ? "non appelé" : degraded ? "indisponible" : "réponse produite", state: rules || degraded ? "skip" : "pass" },
    { label: "Vérificateur", detail: rules || degraded ? "non appelé" : ab ? `rejet : ${REASONS[e.rejected_by_verifier[0]] ?? "non conforme"}` : "conforme", state: rules || degraded ? "skip" : ab ? "fail" : "pass" },
    { label: "Modèle B", detail: ab ? "appelé une fois, conforme" : "pas nécessaire", state: ab ? "pass" : "skip" },
    { label: "Résultat", detail: degraded ? "top-5 SHAP brut" : e.final === "explain" ? "explication vérifiée" : e.final === "abstain" ? "abstention" : "transmis à un humain", state: e.final === "explain" && !degraded ? "pass" : "stop" },
  ];
}

export default function Explainability({ outage }: { outage: Outage }) {
  const [params, setParams] = useSearchParams();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [filter, setFilter] = useState<"all" | "todo" | "critical" | "done">("all");
  const [q, setQ] = useState("");
  const [exp, setExp] = useState<Explanation | null>(null);
  const [loading, setLoading] = useState(false);
  const { decisions, decide, log, toast } = useApp();
  const go = useNavigate();
  const sel = params.get("id") ?? "T01";
  const setSel = (id: string) => setParams({ id }, { replace: true });

  useEffect(() => { getAlerts().then(setAlerts); }, []);
  useEffect(() => { setExp(null); }, [sel, outage.llm]);

  const shown = useMemo(() => alerts.filter((a) => {
    if (filter === "critical" && !a.critical) return false;
    if (filter === "todo" && decisions[a.case_id]) return false;
    if (filter === "done" && !decisions[a.case_id]) return false;
    const s = q.trim().toLowerCase();
    return !s || a.case_id.toLowerCase().includes(s) || a.shap_top5.some((f) => f.feature.includes(s));
  }), [alerts, filter, q, decisions]);
  const a = alerts.find((x) => x.case_id === sel);

  const ask = useCallback(async () => {
    if (loading) return;
    setLoading(true); setExp(null);
    try {
      const r = await explain(sel, { llmDown: outage.llm });
      setExp(r);
      log({ actor: r.route === "rules" ? "Règles" : "Assistant", action: r.route === "rules" ? `precheck : ${r.final}` : `explain_alert (route ${r.route})`, target: sel, status: r.final === "explain" ? "ok" : "escaladé" });
    } finally { setLoading(false); }
  }, [loading, sel, outage.llm, log]);

  const onDecide = (d: Decision) => {
    decide(sel, d);
    log({ actor: "Malek K.", action: `décision : ${DECISION[d][0].toLowerCase()}`, target: sel, status: d === "escalade" ? "escaladé" : "ok" });
    toast({ tone: d === "fraude" ? "error" : d === "legitime" ? "success" : "warning", title: `${sel} : ${DECISION[d][0].toLowerCase()}`, body: "Décision enregistrée dans le journal d'audit." });
    const next = shown.find((x) => x.case_id !== sel && !decisions[x.case_id]);
    if (next) window.setTimeout(() => setSel(next.case_id), 350);
  };

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((ev.target as HTMLElement)?.tagName)) return;
      const i = shown.findIndex((x) => x.case_id === sel);
      if (ev.key === "ArrowDown" && i < shown.length - 1) { ev.preventDefault(); setSel(shown[i + 1].case_id); }
      if (ev.key === "ArrowUp" && i > 0) { ev.preventDefault(); setSel(shown[i - 1].case_id); }
      if (ev.key === "Enter") { ev.preventDefault(); ask(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const done = Object.keys(decisions).length;
  return (
    <Page>
      <PageHead title="Alertes" description="Le détecteur signale, l'assistant explique à partir des contributions SHAP, et vous décidez."
        actions={<Badge tone="brand">{done} / {alerts.length} traitées</Badge>} />

      <div className="grid g-side">
        <Card className="" flat>
          <div style={{ padding: "16px 16px 8px", display: "flex", flexDirection: "column", gap: 12 }}>
            <label className="input sm"><Search size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ID ou variable" aria-label="Chercher une alerte" /></label>
            <ButtonGroup size="sm" value={filter} onChange={setFilter} options={[{ value: "all", label: "Toutes" }, { value: "todo", label: "À traiter" }, { value: "critical", label: "Critiques" }, { value: "done", label: "Traitées" }]} />
          </div>
          {shown.length === 0 ? (
            <Empty icon={Inbox} title="Aucune alerte" text="Rien ne correspond à ce filtre. Changez de filtre ou effacez la recherche." />
          ) : (
            <ul className="queue-list" role="listbox" aria-label="File d'alertes">
              {shown.map((x) => {
                const d = decisions[x.case_id];
                return (
                  <li key={x.case_id} role="option" aria-selected={x.case_id === sel} className="qitem" onClick={() => setSel(x.case_id)}>
                    <span className="risk-ring" style={{ ["--v" as string]: Math.round(x.score * 100) }}>{Math.round(x.score * 100)}</span>
                    <span className="title">{x.case_id} · {CAT[x.category][0]}</span>
                    <span>{d ? <Badge tone={DECISION[d][1]} dot>{DECISION[d][0]}</Badge> : x.critical ? <Badge tone="error" dot>Critique</Badge> : null}</span>
                    <span className="sub">{x.shap_top5[0]?.feature ?? "aucun contexte SHAP"}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="card-foot t-xs muted"><span><span className="kbd">↑</span> <span className="kbd">↓</span> naviguer · <span className="kbd">Entrée</span> expliquer</span></div>
        </Card>

        {a && (
          <AnimatePresence mode="wait">
            <motion.div key={a.case_id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              <Card>
                <div className="card-body" style={{ display: "flex", gap: 24, alignItems: "center", flexWrap: "wrap" }}>
                  <FeaturedIcon icon={FileSearch} tone={a.critical ? "error" : "brand"} size="lg" />
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div className="row" style={{ gap: 8 }}><h2>Alerte {a.case_id}</h2><Badge tone={CAT[a.category][1]}>{CAT[a.category][0]}</Badge>{decisions[a.case_id] && <Badge tone={DECISION[decisions[a.case_id]][1]} dot>{DECISION[decisions[a.case_id]][0]}</Badge>}</div>
                    <p className="muted">{outage.detector ? "Score des règles de secours (détecteur indisponible)" : "Score LightGBM, seuil réglé à 5 % de faux positifs"}</p>
                  </div>
                  <div style={{ textAlign: "right" }}><div className="big-score">{a.score.toFixed(2)}</div><span className="muted t-sm">score de risque</span></div>
                </div>
                {a.question && <div style={{ padding: "0 24px 20px" }}><div className="question"><HelpCircle size={20} /><span>Question de l'analyste : « {a.question} »</span></div></div>}
                <div className="card-foot">
                  <button className="btn primary" onClick={ask} disabled={loading}><Sparkles size={18} />{loading ? "Explication en cours…" : "Expliquer avec l'assistant"}</button>
                  <button className="btn" onClick={() => go("/assistant")}><MessagesSquare size={18} />Poser une question</button>
                </div>
              </Card>

              <Card title="Parcours dans la cascade" description="Chaque étape que la réponse a franchie avant de vous être montrée."
                actions={exp && exp.latency_ms > 0 ? <Badge tone="gray">{(exp.latency_ms / 1000).toFixed(1)} s</Badge> : undefined}>
                <div className="card-body"><Trace steps={traceOf(exp, loading)} /></div>
              </Card>

                <Card title="Explication">
                  <div className="card-body">
                    {!exp ? (
                      <Empty icon={Sparkles} title="Pas encore d'explication" text="Lancez l'assistant pour obtenir une explication vérifiée de cette alerte." />
                    ) : (
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                        <Badge tone={exp.final === "explain" && !exp.degraded ? "success" : "warning"} dot>
                          {exp.degraded ? "Mode dégradé" : exp.final === "explain" ? "Explication vérifiée" : exp.final === "abstain" ? "Abstention" : "Transmis à un humain"}
                        </Badge>
                        <p className="explanation" style={{ marginTop: 12 }}>{exp.explanation}</p>
                        {exp.cited_factors.length > 0 && (
                          <div className="chips">
                            {exp.cited_factors.map((f) => (
                              <span key={f.feature} className="fchip"><span className="mono">{f.feature} = {String(f.value)}</span><span className={f.effect === "augmente" ? "up" : "down"}>{f.effect === "augmente" ? "↑ risque" : "↓ risque"}</span></span>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </div>
                </Card>

                <Card title="Contributions SHAP" description="Les 5 variables qui pèsent le plus sur le score.">
                  <div className="card-body">
                    {a.shap_top5.length ? (
                      <>
                        <ResponsiveContainer width="100%" height={220}>
                          <BarChart data={a.shap_top5.map((f) => ({ name: f.feature, shap: f.shap }))} layout="vertical" margin={{ left: 0, right: 12 }}>
                            <XAxis type="number" tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                            <YAxis type="category" dataKey="name" width={240} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                            <ReferenceLine x={0} stroke={C.axis} />
                            <Tooltip formatter={(v: number) => v.toFixed(2)} contentStyle={{ borderRadius: 8 }} />
                            <Bar dataKey="shap" radius={4} barSize={16}>{a.shap_top5.map((f) => <Cell key={f.feature} fill={f.shap > 0 ? C.risk : C.mitigate} />)}</Bar>
                          </BarChart>
                        </ResponsiveContainer>
                        <div className="legend"><span><i style={{ background: C.risk }} />augmente le risque</span><span><i style={{ background: C.mitigate }} />le diminue</span></div>
                      </>
                    ) : <Empty icon={Inbox} title="Aucune contribution" text="Sans contexte SHAP, l'assistant doit s'abstenir et la question va à un analyste." />}
                  </div>
                </Card>

              <Card title="Votre décision" description="L'assistant n'agit jamais sur un compte. La décision vous appartient et elle est tracée.">
                <div className="card-body decision-bar">
                  <button className="btn danger" onClick={() => onDecide("fraude")}><XCircle size={18} />Fraude confirmée</button>
                  <button className="btn success" onClick={() => onDecide("legitime")}><CheckCircle2 size={18} />Légitime</button>
                  <button className="btn" onClick={() => onDecide("escalade")}><ShieldAlert size={18} />Escalader</button>
                  <span className="muted t-sm" style={{ marginLeft: "auto" }}><Gavel size={14} style={{ verticalAlign: -2 }} /> Passe à l'alerte suivante après la décision</span>
                </div>
              </Card>
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </Page>
  );
}
