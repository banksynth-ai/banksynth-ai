import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, Ban, Bot, Download, FileWarning, Gavel, NotebookPen, Radar, ShieldAlert } from "lucide-react";
import { DEMO } from "../api";
import { activity, alertsDaily, alertsMonthly, routeMix as demoRoutes, sparks } from "../demo/data";
import { useAlerts, useSupervision } from "../live";
import { Avatar, Badge, ButtonGroup, C, Card, downloadCsv, FeaturedIcon, Metric, Page, PageHead, ScoreBar } from "../components/ui";
import { CATEGORY } from "../i18n";
import { useApp } from "../state";
import { SEED_ANNOUNCEMENTS, useCollection } from "../store";
import type { Announcement } from "../store";
import { LEVEL } from "./Announcements";

const FEED_ICON = { explain: Bot, refused: Ban, decision: Gavel, escalate: ShieldAlert, note: NotebookPen, drift: Radar } as const;
const FEED_TONE = { explain: "brand", refused: "error", decision: "success", escalate: "warning", note: "gray", drift: "warning" } as const;

export default function Dashboard() {
  const [range, setRange] = useState<"12m" | "30d" | "7d">("30d");
  const go = useNavigate();
  const { toast, decisions, t, lang, me, log, team, audit } = useApp();
  const alerts = useAlerts();
  const metrics = useSupervision()?.metrics;
  // API mode: routes counted in the database. Demo mode: example figures (the header says so).
  const routes = metrics?.llm?.routes ?? {};
  const nRoutes = Object.values(routes).reduce((a, n) => a + n, 0);
  const ROUTES = [["A", "Modèle A validé", "Model A accepted", "#1D4ED8"], ["B", "Après passage à B", "After model B", "#6090FA"], ["rules", "Règles (sans LLM)", "Rules (no LLM)", "#12B76A"], ["none", "Sans LLM (dégradé)", "No LLM (degraded)", "#F79009"]] as const;
  const routeMix = DEMO ? demoRoutes : ROUTES.filter(([k]) => routes[k]).map(([k, name, en, color]) => ({ name, en, color, value: Math.round((routes[k] / nRoutes) * 100) }));
  const bins = useMemo(() => Array.from({ length: 10 }, (_, i) => ({ day: `${(i / 10).toFixed(1)}–${((i + 1) / 10).toFixed(1)}`, alerts: alerts.filter((a) => Math.min(9, Math.floor(a.score * 10)) === i).length })), [alerts]);
  const series = range === "12m" ? alertsMonthly : range === "30d" ? alertsDaily : alertsDaily.slice(-7);
  const recent = useMemo(() => [...alerts].sort((a, b) => b.score - a.score).slice(0, 6), [alerts]);
  const ago = (m: number) => (m < 60 ? t(`il y a ${m} min`, `${m} min ago`) : t(`il y a ${Math.round(m / 60)} h`, `${Math.round(m / 60)} h ago`));
  const { items: anns } = useCollection<Announcement>("bs-announcements", SEED_ANNOUNCEMENTS);
  const pinned = anns.filter((a) => a.pinned);
  const isMember = (w: string) => team.some((m) => m.name === w) || !["Assistant", "Agent", "Règles", "Rules", "Monitoring", "Détecteur", "Detector"].includes(w);

  return (
    <Page>
      <PageHead
        title={t(`Bonjour ${me.name.split(" ")[0]}`, `Hello ${me.name.split(" ")[0]}`)}
        description={t(`Alertes de fraude à l'ouverture de compte, assistant d'explication et santé du système · ${me.role.fr}.`, `Account-opening fraud alerts, the explanation assistant and system health · ${me.role.en}.`)}
        actions={<>
          <button className="btn" onClick={() => {
            downloadCsv("alertes.csv", alerts.map((a) => ({ id: a.case_id, score: a.score, categorie: a.category, critique: !!a.critical })));
            log({ action: t("export des alertes (CSV)", "alerts export (CSV)"), target: "alertes", status: "info" });
            toast({ tone: "success", title: t("Export prêt", "Export ready"), body: t("alertes.csv a été téléchargé.", "alertes.csv has been downloaded.") });
          }}><Download size={18} />{t("Exporter", "Export")}</button>
          <button className="btn primary" onClick={() => go("/alertes")}><FileWarning size={18} />{t("Traiter les alertes", "Review alerts")}</button>
        </>}
      />
      {pinned.map((a) => (
        <div key={a.id} className={`ann-banner ${a.level}`} role="status">
          <span className={`badge ${LEVEL[a.level].tone}`}><i className="dot" />{LEVEL[a.level][lang]}</span>
          <div><b>{a.title}</b><span className="muted"> · {a.body}</span></div>
          <span className="t-xs muted" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>{a.author}</span>
        </div>
      ))}

      <div className="grid g-4 mb">
        {DEMO
          ? <Metric id="m1" title={t("Alertes ce mois", "Alerts this month")} value={6090} trend={4.2} good="down" spark={sparks.alerts} sparkColor={C.brand} trendLabel={t("vs mois dernier", "vs last month")} />
          : <Metric id="m1" title={t("Alertes, mois 6 complet (mesuré)", "Alerts, full month 6 (measured)")} value={6105} />}
        {DEMO
          ? <Metric id="m2" title={t("Vraies fraudes parmi les alertes", "True frauds among alerts")} value={12.5} decimals={1} suffix=" %" trend={1.8} spark={sparks.precision} trendLabel={t("vs mois dernier", "vs last month")} />
          : <Metric id="m2" title={t("Vraies fraudes parmi ces alertes", "True frauds among these alerts")} value={12.6} decimals={1} suffix=" %" />}
        <Metric id="m3" title={t("Conformité de la cascade (J2)", "Cascade compliance (J2)")} value={83.3} decimals={1} suffix=" %" trend={92.4} spark={DEMO ? sparks.verified : undefined} trendLabel={t("vs petit modèle seul", "vs small model alone")} />
        <Metric id="m4" title={t("Latence médiane (J2, CPU)", "Median latency (J2, CPU)")} value={10.6} decimals={1} suffix=" s" trend={-62.5} good="down" spark={DEMO ? sparks.latency : undefined} trendLabel={t("vs grand modèle seul", "vs large model alone")} />
      </div>

      <div className="grid g-2-1 mb">
        {!DEMO ? (
          <Card title={t("Alertes récentes par score", "Recent alerts by score")} description={t(`${alerts.length} dernières alertes enregistrées par l'API.`, `Last ${alerts.length} alerts stored by the API.`)}>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={bins} margin={{ left: -12, right: 8, top: 8 }}>
                  <CartesianGrid vertical={false} stroke={C.grid} />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", background: "var(--surface)" }} />
                  <Bar dataKey="alerts" name={t("Alertes", "Alerts")} fill={C.brand} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        ) : (
        <Card title={t("Volume d'alertes", "Alert volume")} description={t("Alertes émises au seuil de 5 % de faux positifs, et fraudes confirmées par les analystes.", "Alerts raised at a 5% false positive rate, and frauds confirmed by analysts.")}
          actions={<ButtonGroup size="sm" value={range} onChange={setRange} options={[{ value: "12m", label: t("12 mois", "12 months") }, { value: "30d", label: t("30 jours", "30 days") }, { value: "7d", label: t("7 jours", "7 days") }]} />}>
          <div className="card-body">
            <div className="legend" style={{ marginBottom: 12 }}><span><i style={{ background: C.brand }} />{t("Alertes", "Alerts")}</span><span><i style={{ background: C.brandLight }} />{t("Fraudes confirmées", "Confirmed frauds")}</span></div>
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
                <Area type="monotone" dataKey="alerts" name={t("Alertes", "Alerts")} stroke={C.brand} strokeWidth={2} fill="url(#gA)" />
                <Area type="monotone" dataKey="confirmed" name={t("Fraudes confirmées", "Confirmed frauds")} stroke={C.brandLight} strokeWidth={2} fill="url(#gB)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        )}

        <Card title={t("Parcours des explications", "Where explanations end")} description={t("Où se termine chaque explication dans la cascade.", "Where each explanation ends in the cascade.")}>
          {routeMix.length === 0 ? <p className="muted t-sm card-body">{t("Aucune explication demandée pour l'instant.", "No explanation requested yet.")}</p> : <div className="card-body">
            <div style={{ position: "relative", height: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={routeMix.map((r) => ({ ...r, label: lang === "en" ? r.en : r.name }))} dataKey="value" nameKey="label" innerRadius={62} outerRadius={90} paddingAngle={2} stroke="none" startAngle={90} endAngle={-270}>
                    {routeMix.map((r) => <Cell key={r.name} fill={r.color} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => `${v} %`} />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", pointerEvents: "none" }}>
                <div><div style={{ fontSize: 24, fontWeight: 600 }}>{routeMix.filter((r) => r.name.startsWith("Modèle A") || r.name.startsWith("Règles")).reduce((a, r) => a + r.value, 0)} %</div><div className="muted t-xs">{t("sans correction", "no correction")}</div></div>
              </div>
            </div>
            <ul className="feed" style={{ marginTop: 12 }}>
              {routeMix.map((r) => (
                <li key={r.name} style={{ padding: "8px 0", alignItems: "center" }}>
                  <i style={{ width: 8, height: 8, borderRadius: 8, background: r.color }} />
                  <span style={{ flex: 1 }}>{lang === "en" ? r.en : r.name}</span><b className="num">{r.value} %</b>
                </li>
              ))}
            </ul>
          </div>}
        </Card>
      </div>

      <div className="grid g-2-1">
        <Card title={<span className="row">{t("Alertes prioritaires", "Priority alerts")} <Badge tone="brand">{t(`${alerts.length} en file`, `${alerts.length} in queue`)}</Badge></span>} description={t("Triées par score du détecteur.", "Sorted by detector score.")}
          actions={<button className="btn sm" onClick={() => go("/alertes")}>{t("Tout voir", "View all")}<ArrowRight size={16} /></button>}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t("Alerte", "Alert")}</th><th>Type</th><th>Score</th><th>{t("Statut", "Status")}</th></tr></thead>
              <tbody>
                {recent.map((a, i) => {
                  const [fr, en, tone] = CATEGORY[a.category];
                  const d = decisions[a.case_id];
                  return (
                    <motion.tr key={a.case_id} className="clickable" onClick={() => go(`/alertes?id=${a.case_id}`)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.05 * i }}>
                      <td><div className="cell-id"><FeaturedIcon icon={FileWarning} tone={a.critical ? "error" : "gray"} /><div><b>{a.case_id}</b><div className="t-xs mono">{a.shap_top5[0]?.feature ?? t("sans contexte SHAP", "no SHAP context")}</div></div></div></td>
                      <td><Badge tone={tone}>{lang === "en" ? en : fr}</Badge></td>
                      <td><ScoreBar value={a.score} /></td>
                      <td>{d ? <Badge tone="success" dot>{t("Décidée", "Decided")}</Badge> : a.critical ? <Badge tone="error" dot>{t("Critique", "Critical")}</Badge> : <Badge tone="gray" dot>{t("À traiter", "To review")}</Badge>}</td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title={t("Activité de l'équipe", "Team activity")} actions={<button className="btn sm ghost" onClick={() => go("/audit")}>{t("Journal", "Log")}</button>}>
          <div className="card-body" style={{ paddingTop: 8 }}>
            <ul className="feed">
              {!DEMO && audit.length === 0 && <li className="muted t-sm">{t("Aucune action enregistrée.", "No action recorded.")}</li>}
              {!DEMO && audit.slice(0, 6).map((e) => (
                <li key={e.id}>
                  <Avatar name={e.actor} size="sm" tone="brand" />
                  <div><span className="who">{e.actor}</span> <span className="muted">{e.action} · {e.target}</span><time>{e.time}</time></div>
                </li>
              ))}
              {DEMO && activity.map((e) => (
                <li key={e.fr}>
                  {isMember(e.who) ? <Avatar name={e.who} size="sm" tone="brand" /> : <FeaturedIcon icon={FEED_ICON[e.kind as keyof typeof FEED_ICON]} tone={FEED_TONE[e.kind as keyof typeof FEED_TONE]} />}
                  <div><span className="who">{lang === "en" ? ({ "Règles": "Rules", Membre: "Member" } as Record<string, string>)[e.who] ?? e.who.replace("Membre", "Member") : e.who}</span> <span className="muted">{lang === "en" ? e.en : e.fr}</span><time>{ago(e.when)}</time></div>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </Page>
  );
}
