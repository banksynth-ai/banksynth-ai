import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, Ban, Bot, Download, FileWarning, Gavel, NotebookPen, Radar, ShieldAlert } from "lucide-react";
import { activity, alerts, alertsDaily, alertsMonthly, routeMix, sparks } from "../demo/data";
import { Avatar, Badge, ButtonGroup, C, Card, downloadCsv, FeaturedIcon, Metric, Page, PageHead, ScoreBar } from "../components/ui";
import type { Tone } from "../components/ui";
import { useApp } from "../state";

const CAT: Record<string, [string, Tone]> = {
  usuel: ["Usuelle", "gray"], complexe: ["Profil plat", "blue"], source_absente: ["Contexte absent", "warning"],
  contradictoire: ["Facteurs opposés", "brand"], injection: ["Injection", "error"], sensible: ["Question sensible", "warning"],
};
const FEED_ICON = { explain: Bot, refused: Ban, decision: Gavel, escalate: ShieldAlert, note: NotebookPen, drift: Radar } as const;
const FEED_TONE = { explain: "brand", refused: "error", decision: "success", escalate: "warning", note: "gray", drift: "warning" } as const;

export default function Dashboard() {
  const [range, setRange] = useState<"12m" | "30d" | "7d">("30d");
  const go = useNavigate();
  const { toast, decisions } = useApp();
  const series = range === "12m" ? alertsMonthly : range === "30d" ? alertsDaily : alertsDaily.slice(-7);
  const recent = useMemo(() => [...alerts].sort((a, b) => b.score - a.score).slice(0, 6), []);

  return (
    <Page>
      <PageHead
        title="Bon retour, Malek"
        description="Suivi des alertes de fraude à l'ouverture de compte, de l'assistant d'explication et de la santé du système."
        actions={<>
          <button className="btn" onClick={() => { downloadCsv("alertes.csv", alerts.map((a) => ({ id: a.case_id, score: a.score, categorie: a.category, critique: !!a.critical }))); toast({ tone: "success", title: "Export prêt", body: "alertes.csv a été téléchargé." }); }}><Download size={18} />Exporter</button>
          <button className="btn primary" onClick={() => go("/alertes")}><FileWarning size={18} />Traiter les alertes</button>
        </>}
      />

      <div className="grid g-4 mb">
        <Metric id="m1" title="Alertes ce mois" value={6090} trend={4.2} good="down" spark={sparks.alerts} sparkColor={C.brand} trendLabel="vs mois dernier" />
        <Metric id="m2" title="Vraies fraudes parmi les alertes" value={12.5} decimals={1} suffix=" %" trend={1.8} spark={sparks.precision} />
        <Metric id="m3" title="Explications vérifiées" value={93} suffix=" %" trend={3.1} spark={sparks.verified} trendLabel="sur 7 jours" />
        <Metric id="m4" title="Latence p95 de l'assistant" value={4.3} decimals={1} suffix=" s" trend={-6.5} good="down" spark={sparks.latency} trendLabel="sur 7 jours" />
      </div>

      <div className="grid g-2-1 mb">
        <Card title="Volume d'alertes" description="Alertes émises au seuil de 5 % de faux positifs, et fraudes confirmées par les analystes."
          actions={<ButtonGroup size="sm" value={range} onChange={setRange} options={[{ value: "12m", label: "12 mois" }, { value: "30d", label: "30 jours" }, { value: "7d", label: "7 jours" }]} />}>
          <div className="card-body">
            <div className="legend" style={{ marginBottom: 12 }}><span><i style={{ background: C.brand }} />Alertes</span><span><i style={{ background: C.brandLight }} />Fraudes confirmées</span></div>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={series} margin={{ left: -12, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="gA" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.brand} stopOpacity={0.22} /><stop offset="100%" stopColor={C.brand} stopOpacity={0} /></linearGradient>
                  <linearGradient id="gB" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.brandLight} stopOpacity={0.25} /><stop offset="100%" stopColor={C.brandLight} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} interval="preserveStartEnd" />
                <YAxis tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", background: "var(--surface)" }} />
                <Area type="monotone" dataKey="alerts" name="Alertes" stroke={C.brand} strokeWidth={2} fill="url(#gA)" />
                <Area type="monotone" dataKey="confirmed" name="Fraudes confirmées" stroke={C.brandLight} strokeWidth={2} fill="url(#gB)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Parcours des explications" description="Où se termine chaque explication dans la cascade.">
          <div className="card-body">
            <div style={{ position: "relative", height: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={routeMix} dataKey="value" innerRadius={62} outerRadius={90} paddingAngle={2} stroke="none" startAngle={90} endAngle={-270}>
                    {routeMix.map((r) => <Cell key={r.name} fill={r.color} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => `${v} %`} />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", pointerEvents: "none" }}>
                <div><div style={{ fontSize: 24, fontWeight: 600 }}>79 %</div><div className="muted t-xs">sans correction</div></div>
              </div>
            </div>
            <ul className="feed" style={{ marginTop: 12 }}>
              {routeMix.map((r) => (
                <li key={r.name} style={{ padding: "8px 0", alignItems: "center" }}>
                  <i style={{ width: 8, height: 8, borderRadius: 8, background: r.color }} />
                  <span style={{ flex: 1 }}>{r.name}</span><b className="num">{r.value} %</b>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <div className="grid g-2-1">
        <Card title={<span className="row">Alertes prioritaires <Badge tone="brand">{alerts.length} en file</Badge></span>} description="Triées par score du détecteur."
          actions={<button className="btn sm" onClick={() => go("/alertes")}>Tout voir<ArrowRight size={16} /></button>}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Alerte</th><th>Type</th><th>Score</th><th>Statut</th></tr></thead>
              <tbody>
                {recent.map((a, i) => {
                  const [label, tone] = CAT[a.category];
                  const d = decisions[a.case_id];
                  return (
                    <motion.tr key={a.case_id} className="clickable" onClick={() => go(`/alertes?id=${a.case_id}`)}
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.05 * i }}>
                      <td><div className="cell-id"><FeaturedIcon icon={FileWarning} tone={a.critical ? "error" : "gray"} /><div><b>{a.case_id}</b><div className="t-xs mono">{a.shap_top5[0]?.feature ?? "sans contexte SHAP"}</div></div></div></td>
                      <td><Badge tone={tone}>{label}</Badge></td>
                      <td><ScoreBar value={a.score} /></td>
                      <td>{d ? <Badge tone="success" dot>Décidée</Badge> : a.critical ? <Badge tone="error" dot>Critique</Badge> : <Badge tone="gray" dot>À traiter</Badge>}</td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Activité récente" actions={<button className="btn sm ghost" onClick={() => go("/audit")}>Journal</button>}>
          <div className="card-body" style={{ paddingTop: 8 }}>
            <ul className="feed">
              {activity.map((e) => (
                <li key={e.what}>
                  {e.who.startsWith("Malek") ? <Avatar name={e.who} size="sm" tone="brand" /> : <FeaturedIcon icon={FEED_ICON[e.kind as keyof typeof FEED_ICON]} tone={FEED_TONE[e.kind as keyof typeof FEED_TONE]} />}
                  <div><span className="who">{e.who}</span> <span className="muted">{e.what}</span><time>{e.when}</time></div>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </Page>
  );
}
