import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, FileSearch, Gavel, HelpCircle, Inbox, MessagesSquare, Search, ShieldAlert, Sparkles, XCircle } from "lucide-react";
import type { Outage } from "../App";
import { DEMO, explain, getAlerts, recordDecision } from "../api";
import { useAuth } from "../auth";
import AlertNotes from "../components/AlertNotes";
import { SEED_ESCALATIONS, useCollection } from "../store";
import type { Escalation } from "../store";
import { Badge, ButtonGroup, C, Card, Empty, FeaturedIcon, Page, PageHead, Trace } from "../components/ui";
import type { StepState, Tone } from "../components/ui";
import { CATEGORY, REASONS } from "../i18n";
import { useApp, notifyLocal } from "../state";
import type { Decision } from "../state";
import type { Alert, Explanation } from "../types";

const DECISION: Record<Decision, [string, string, Tone]> = {
  fraude: ["Fraude confirmée", "Confirmed fraud", "error"], legitime: ["Légitime", "Legitimate", "success"], escalade: ["Escaladée", "Escalated", "warning"],
};
type T = (fr: string, en: string) => string;

function traceOf(e: Explanation | null, loading: boolean, t: T, en: boolean): { label: string; detail: string; state: StepState }[] {
  if (!e) {
    const s: StepState = loading ? "run" : "idle";
    return [
      { label: t("Règles", "Rules"), detail: "precheck()", state: s },
      { label: t("Modèle A", "Model A"), detail: "Qwen2.5 1.5B", state: "idle" },
      { label: t("Vérificateur", "Verifier"), detail: "Pydantic + SHAP", state: "idle" },
      { label: t("Modèle B", "Model B"), detail: "Mistral 7B", state: "idle" },
      { label: t("Résultat", "Result"), detail: t("en attente", "pending"), state: "idle" },
    ];
  }
  const rules = e.route === "rules", degraded = !!e.degraded, ab = e.route === "A>B";
  return [
    { label: t("Règles", "Rules"), detail: rules ? (e.final === "escalate" ? t("question sensible", "sensitive question") : t("contexte absent", "missing context")) : t("contrôle passé", "check passed"), state: rules ? "stop" : "pass" },
    { label: t("Modèle A", "Model A"), detail: rules ? t("non appelé", "not called") : degraded ? t("indisponible", "unavailable") : t("réponse produite", "answer produced"), state: rules || degraded ? "skip" : "pass" },
    { label: t("Vérificateur", "Verifier"), detail: rules || degraded ? t("non appelé", "not called") : ab ? `${t("rejet", "rejected")} : ${REASONS[e.rejected_by_verifier[0]]?.[en ? 1 : 0] ?? t("non conforme", "non-compliant")}` : t("conforme", "compliant"), state: rules || degraded ? "skip" : ab ? "fail" : "pass" },
    { label: t("Modèle B", "Model B"), detail: ab ? t("appelé une fois, conforme", "called once, compliant") : t("pas nécessaire", "not needed"), state: ab ? "pass" : "skip" },
    { label: t("Résultat", "Result"), detail: degraded ? t("top-5 SHAP brut", "raw SHAP top-5") : e.final === "explain" ? t("explication vérifiée", "verified explanation") : e.final === "abstain" ? t("abstention", "abstention") : t("transmis à un humain", "sent to a human"), state: e.final === "explain" && !degraded ? "pass" : "stop" },
  ];
}

export default function Explainability({ outage }: { outage: Outage }) {
  const [params, setParams] = useSearchParams();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [filter, setFilter] = useState<"all" | "todo" | "critical" | "done">("all");
  const [q, setQ] = useState("");
  const [exp, setExp] = useState<Explanation | null>(null);
  const [loading, setLoading] = useState(false);
  const { decisions, decide, log, toast, notify, t, lang, me } = useApp();
  const { can } = useAuth();
  const readOnly = !can("decide");
  const esc = useCollection<Escalation>("bs-escalations", SEED_ESCALATIONS);
  const en = lang === "en";
  const cat = (c: string) => CATEGORY[c][en ? 1 : 0];
  const dec = (d: Decision) => DECISION[d][en ? 1 : 0];
  const go = useNavigate();
  const sel = params.get("id") ?? "T01";
  const setSel = (id: string) => setParams({ id }, { replace: true });

  useEffect(() => {
    getAlerts()
      .then((rows) => {
        setAlerts(rows);
        if (!DEMO && rows.length && !rows.some((x) => x.case_id === params.get("id"))) setParams({ id: rows[0].case_id }, { replace: true });
      })
      .catch(() => toast({ tone: "error", title: t("API injoignable", "API unreachable"), body: t("Les alertes n'ont pas pu être chargées.", "Alerts could not be loaded.") }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
      if (r.final === "escalate") notify({ title: `${sel} transmise à un analyste`, body: "Question sensible : aucun modèle n'a été appelé.", en: { title: `${sel} sent to an analyst`, body: "Sensitive question: no model was called." }, to: `/alertes?id=${sel}`, tone: "warning" });
    } finally { setLoading(false); }
  }, [loading, sel, outage.llm, log, notify]);

  const onDecide = (d: Decision) => {
    decide(sel, d);
    if (d === "escalade" && !esc.items.some((e) => e.alertId === sel && e.status === "ouverte")) {
      esc.create({ alertId: sel, from: me.name, reason: t("Escaladé depuis la page Alertes : validation du superviseur demandée.", "Escalated from the Alerts page: supervisor sign-off requested."), status: "ouverte" }, "ESC");
      notifyLocal({ title: t(`Nouvelle escalade sur ${sel}`, `New escalation on ${sel}`), body: me.name, en: { title: `New escalation on ${sel}`, body: me.name }, to: "/escalades", tone: "warning", roles: ["supervisor"] });
    }
    recordDecision(sel, d, me.name).catch(() => toast({ tone: "error", title: t("Décision non enregistrée côté serveur", "Decision not saved on the server"), body: t("L'API a refusé la note.", "The API rejected the note.") }));
    log({ action: `décision : ${DECISION[d][0].toLowerCase()}`, target: sel, status: d === "escalade" ? "escaladé" : "ok" });
    toast({ tone: d === "fraude" ? "error" : d === "legitime" ? "success" : "warning", title: `${sel} : ${dec(d).toLowerCase()}`, body: t("Décision enregistrée dans le journal d'audit.", "Decision recorded in the audit log.") });
    notify({ title: `${sel} : ${DECISION[d][0].toLowerCase()}`, body: "Décision enregistrée dans le journal d'audit.", en: { title: `${sel}: ${DECISION[d][1].toLowerCase()}`, body: "Decision recorded in the audit log." }, to: "/audit", tone: d === "fraude" ? "error" : d === "legitime" ? "success" : "warning" });
    const next = shown.find((x) => x.case_id !== sel && !decisions[x.case_id]);
    if (next) window.setTimeout(() => setSel(next.case_id), 350);
  };

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((ev.target as HTMLElement)?.tagName)) return;
      const i = shown.findIndex((x) => x.case_id === sel);
      if (ev.key === "ArrowDown" && i < shown.length - 1) { ev.preventDefault(); setSel(shown[i + 1].case_id); }
      if (ev.key === "ArrowUp" && i > 0) { ev.preventDefault(); setSel(shown[i - 1].case_id); }
      if (ev.key === "Enter" && !readOnly) { ev.preventDefault(); ask(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const done = Object.keys(decisions).length;
  return (
    <Page>
      <PageHead title={t("Alertes", "Alerts")} description={t("Le détecteur signale, l'assistant explique à partir des contributions SHAP, et vous décidez.", "The detector flags, the assistant explains from SHAP contributions, and you decide.")}
        actions={<>{readOnly && <Badge tone="warning" dot>{t("Lecture seule", "Read-only")}</Badge>}<Badge tone="brand">{done} / {alerts.length} {t("traitées", "reviewed")}</Badge></>} />

      <div className="grid g-side">
        <Card className="" flat>
          <div style={{ padding: "16px 16px 8px", display: "flex", flexDirection: "column", gap: 12 }}>
            <label className="input sm"><Search size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ID ou variable", "ID or variable")} aria-label={t("Chercher une alerte", "Search alerts")} /></label>
            <ButtonGroup size="sm" value={filter} onChange={setFilter} options={[{ value: "all", label: t("Toutes", "All") }, { value: "todo", label: t("À traiter", "To review") }, { value: "critical", label: t("Critiques", "Critical") }, { value: "done", label: t("Traitées", "Reviewed") }]} />
          </div>
          {shown.length === 0 ? (
            <Empty icon={Inbox} title={t("Aucune alerte", "No alerts")} text={t("Rien ne correspond à ce filtre. Changez de filtre ou effacez la recherche.", "Nothing matches this filter. Change the filter or clear the search.")} />
          ) : (
            <ul className="queue-list" role="listbox" aria-label={t("File d'alertes", "Alert queue")}>
              {shown.map((x) => {
                const d = decisions[x.case_id];
                return (
                  <li key={x.case_id} role="option" aria-selected={x.case_id === sel} className="qitem" onClick={() => setSel(x.case_id)}>
                    <span className="risk-ring" style={{ ["--v" as string]: Math.round(x.score * 100) }}>{Math.round(x.score * 100)}</span>
                    <span className="title">{x.case_id} · {cat(x.category)}</span>
                    <span>{d ? <Badge tone={DECISION[d][2]} dot>{dec(d)}</Badge> : x.critical ? <Badge tone="error" dot>{t("Critique", "Critical")}</Badge> : null}</span>
                    <span className="sub">{x.shap_top5[0]?.feature ?? t("aucun contexte SHAP", "no SHAP context")}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="card-foot t-xs muted"><span><span className="kbd">↑</span> <span className="kbd">↓</span> {t("naviguer", "move")} · <span className="kbd">{t("Entrée", "Enter")}</span> {t("expliquer", "explain")}</span></div>
        </Card>

        {a && (
          <AnimatePresence mode="wait">
            <motion.div key={a.case_id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              <Card>
                <div className="card-body" style={{ display: "flex", gap: 24, alignItems: "center", flexWrap: "wrap" }}>
                  <FeaturedIcon icon={FileSearch} tone={a.critical ? "error" : "brand"} size="lg" />
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div className="row" style={{ gap: 8 }}><h2>{t("Alerte", "Alert")} {a.case_id}</h2><Badge tone={CATEGORY[a.category][2]}>{cat(a.category)}</Badge>{decisions[a.case_id] && <Badge tone={DECISION[decisions[a.case_id]][2]} dot>{dec(decisions[a.case_id])}</Badge>}</div>
                    <p className="muted">{outage.detector ? t("Score des règles de secours (détecteur indisponible)", "Fallback rules score (detector unavailable)") : t("Score LightGBM, seuil réglé à 5 % de faux positifs", "LightGBM score, threshold set at a 5% false positive rate")}</p>
                  </div>
                  <div style={{ textAlign: "right" }}><div className="big-score">{a.score.toFixed(2)}</div><span className="muted t-sm">{t("score de risque", "risk score")}</span></div>
                </div>
                {a.question && <div style={{ padding: "0 24px 20px" }}><div className="question"><HelpCircle size={20} /><span>{t("Question de l'analyste", "Analyst question")} : « {a.question} »</span></div></div>}
                <div className="card-foot">
                  <button className="btn primary" onClick={ask} disabled={loading || readOnly} title={readOnly ? t("Rôle en lecture seule", "Read-only role") : undefined}><Sparkles size={18} />{loading ? t("Explication en cours…", "Explaining…") : t("Expliquer avec l'assistant", "Explain with the assistant")}</button>
                  <button className="btn" onClick={() => go("/assistant")}><MessagesSquare size={18} />{t("Poser une question", "Ask a question")}</button>
                </div>
              </Card>

              <Card title={t("Parcours dans la cascade", "Route through the cascade")} description={t("Chaque étape que la réponse a franchie avant de vous être montrée.", "Every step the answer went through before it reached you.")}
                actions={exp && exp.latency_ms > 0 ? <Badge tone="gray">{(exp.latency_ms / 1000).toFixed(1)} s</Badge> : undefined}>
                <div className="card-body"><Trace steps={traceOf(exp, loading, t, en)} /></div>
              </Card>

                <Card title={t("Explication", "Explanation")}>
                  <div className="card-body">
                    {!exp ? (
                      <Empty icon={Sparkles} title={t("Pas encore d'explication", "No explanation yet")} text={t("Lancez l'assistant pour obtenir une explication vérifiée de cette alerte.", "Run the assistant to get a verified explanation of this alert.")} />
                    ) : (
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                        <Badge tone={exp.final === "explain" && !exp.degraded ? "success" : "warning"} dot>
                          {exp.degraded ? t("Mode dégradé", "Degraded mode") : exp.final === "explain" ? t("Explication vérifiée", "Verified explanation") : exp.final === "abstain" ? "Abstention" : t("Transmis à un humain", "Sent to a human")}
                        </Badge>
                        <p className="explanation" style={{ marginTop: 12 }}>{exp.explanation}</p>
                        {exp.cited_factors.length > 0 && (
                          <div className="chips">
                            {exp.cited_factors.map((f) => (
                              <span key={f.feature} className="fchip"><span className="mono">{f.feature} = {String(f.value)}</span><span className={f.effect === "augmente" ? "up" : "down"}>{f.effect === "augmente" ? t("↑ risque", "↑ risk") : t("↓ risque", "↓ risk")}</span></span>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </div>
                </Card>

                <Card title={t("Contributions SHAP", "SHAP contributions")} description={t("Les 5 variables qui pèsent le plus sur le score.", "The 5 variables that weigh most on the score.")}>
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
                        <div className="legend"><span><i style={{ background: C.risk }} />{t("augmente le risque", "raises the risk")}</span><span><i style={{ background: C.mitigate }} />{t("le diminue", "lowers it")}</span></div>
                      </>
                    ) : <Empty icon={Inbox} title={t("Aucune contribution", "No contributions")} text={t("Sans contexte SHAP, l'assistant doit s'abstenir et la question va à un analyste.", "Without SHAP context, the assistant must abstain and the question goes to an analyst.")} />}
                  </div>
                </Card>

              <Card title={t("Votre décision", "Your decision")} description={t("L'assistant n'agit jamais sur un compte. La décision vous appartient et elle est tracée.", "The assistant never acts on an account. The decision is yours and it is logged.")}>
                <div className="card-body decision-bar">
                  <button className="btn danger" onClick={() => onDecide("fraude")} disabled={readOnly}><XCircle size={18} />{t("Fraude confirmée", "Confirmed fraud")}</button>
                  <button className="btn success" onClick={() => onDecide("legitime")} disabled={readOnly}><CheckCircle2 size={18} />{t("Légitime", "Legitimate")}</button>
                  <button className="btn" onClick={() => onDecide("escalade")} disabled={readOnly}><ShieldAlert size={18} />{t("Escalader", "Escalate")}</button>
                  <span className="muted t-sm" style={{ marginLeft: "auto" }}><Gavel size={14} style={{ verticalAlign: -2 }} /> {readOnly ? t("Votre rôle consulte sans décider (séparation des tâches).", "Your role reviews without deciding (segregation of duties).") : t("Passe à l'alerte suivante après la décision", "Moves to the next alert after the decision")}</span>
                </div>
              </Card>
              <div style={{ marginTop: 24 }}><AlertNotes alertId={sel} /></div>
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </Page>
  );
}
