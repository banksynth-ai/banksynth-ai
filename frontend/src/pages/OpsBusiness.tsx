import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Cpu, Database, Gauge, Server, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Outage } from "../App";
import { drift, latency } from "../demo/data";
import { Badge, C, Card, CountUp, FeaturedIcon, Page, PageHead, Switch } from "../components/ui";
import { useApp } from "../state";
import { useAuth } from "../auth";

const eur = (x: number) => `${Math.round(x).toLocaleString("fr-FR")} €`;

function Slider({ label, value, min, max, step, onChange, unit = "" }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <label style={{ display: "block" }}>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}><span className="t-sm" style={{ color: "var(--text-2)", fontWeight: 500 }}>{label}</span><b className="num t-sm">{value.toLocaleString("fr-FR")}{unit}</b></div>
      <input className="range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export default function OpsBusiness({ outage, setOutage, mode = "business" }: { outage: Outage; setOutage: (o: Outage) => void; mode?: "business" | "system" }) {
  const sys = mode === "system";
  const { toast, log, notify, t } = useApp();
  const [p, setP] = useState({ alerts: 73080, minSaved: 3, review: 0.5, rate: 45, frauds: 14200, recallGain: 2, loss: 500, setup: 120000, run: 40000 });
  const set = (k: keyof typeof p) => (v: number) => setP({ ...p, [k]: v });
  const r = useMemo(() => {
    const gross = (p.alerts * p.minSaved / 60) * p.rate, review = (p.alerts * p.review / 60) * p.rate, fraud = p.frauds * (p.recallGain / 100) * p.loss;
    const net = gross - review + fraud, total = p.setup + p.run;
    return { gross, review, fraud, net, total, roi: ((net - total) / total) * 100, payback: net - p.run > 0 ? (p.setup / (net - p.run)) * 12 : null };
  }, [p]);
  const perHour = 1_293_000 / 8760;
  const cost = { open: perHour * 0.011 * 500, closed: perHour * 0.989 * 0.2 * 300, degraded: 0.4 * perHour * 0.011 * 500 + perHour * 0.1 * (10 / 60) * 45 };

  const { can } = useAuth();
  const flip = (k: keyof Outage) => (v: boolean) => {
    if (!can("simulate_outage")) { toast({ tone: "warning", title: t("Action non autorisée", "Action not allowed"), body: t("Votre rôle consulte cette page en lecture seule.", "Your role views this page read-only.") }); return; }
    setOutage({ ...outage, [k]: v });
    log({ actor: "Monitoring", action: `${k === "detector" ? "détecteur" : "assistant LLM"} ${v ? "indisponible (simulation)" : "rétabli"}`, target: "système", status: v ? "escaladé" : "info" });
    toast({ tone: v ? "warning" : "success", title: v ? t("Panne simulée", "Outage simulated") : t("Service rétabli", "Service restored"), body: v ? t("Le mode dégradé est actif dans toute la console.", "Degraded mode is active across the console.") : t("Retour au fonctionnement normal.", "Back to normal operation.") });
    if (v) notify({ title: `${k === "detector" ? "Détecteur" : "Assistant LLM"} indisponible`, body: "Mode dégradé activé (simulation).", en: { title: `${k === "detector" ? "Detector" : "LLM assistant"} unavailable`, body: "Degraded mode on (simulation)." }, to: "/ops", tone: "error" });
  };
  const services: { name: string; desc: string; icon: LucideIcon; down: boolean; uptime: string }[] = [
    { name: t("Détecteur LightGBM", "LightGBM detector"), desc: "/score · p95 430 ms", icon: Gauge, down: outage.detector, uptime: "99,95 %" },
    { name: t("Assistant LLM", "LLM assistant"), desc: "Ollama · Qwen 1.5B + Mistral 7B", icon: Cpu, down: outage.llm, uptime: "99,4 %" },
    { name: "API FastAPI", desc: "/explain · /health · /metrics", icon: Server, down: false, uptime: "99,98 %" },
    { name: "PostgreSQL", desc: t("alertes, explications, journal", "alerts, explanations, log"), icon: Database, down: false, uptime: "100 %" },
  ];

  return (
    <Page>
      {sys
        ? <PageHead title={t("Supervision du système", "System monitoring")} description={t("Disponibilité des services, latence, dérive des données et tests de panne. Vue technique de la DSI, sans données client.", "Service availability, latency, data drift and outage drills. IT view, with no customer data.")} />
        : <PageHead title={t("Pilotage et ROI", "Performance & ROI")} description={t("Santé du système, coût d'une panne et valeur créée pour l'équipe anti-fraude.", "System health, cost of an outage and value created for the fraud team.")} />}

      <div className="grid g-4 mb">
        {services.map((s) => (
          <Card key={s.name}>
            <div className="card-body">
              <div className="row" style={{ justifyContent: "space-between" }}><FeaturedIcon icon={s.icon} tone={s.down ? "error" : "success"} /><Badge tone={s.down ? "error" : "success"} dot>{s.down ? t("Indisponible", "Unavailable") : t("Opérationnel", "Operational")}</Badge></div>
              <h3 style={{ marginTop: 16 }}>{s.name}</h3>
              <p className="muted t-sm">{s.desc}</p>
              <p className="t-xs muted" style={{ marginTop: 8 }}>{t("Disponibilité 30 j", "30-day uptime")} : <b style={{ color: "var(--text)" }}>{s.uptime}</b></p>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid g-2 mb">
        <Card title={t("Latence p95 de /score", "p95 latency of /score")} description={t("Seuil d'alerte à 800 ms.", "Alert threshold at 800 ms.")}>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={latency} margin={{ left: -16 }}>
                <defs><linearGradient id="gL" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.brand} stopOpacity={0.2} /><stop offset="100%" stopColor={C.brand} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                <ReferenceLine y={800} stroke={C.risk} strokeDasharray="4 4" />
                <Tooltip contentStyle={{ borderRadius: 8 }} />
                <Area type="monotone" dataKey="p95" stroke={C.brand} strokeWidth={2} fill="url(#gL)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t("Dérive des données (PSI)", "Data drift (PSI)")} description={t("Au-delà de 0,2, le détecteur doit être réentraîné.", "Above 0.2, the detector must be retrained.")}>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={drift} layout="vertical" margin={{ left: 8 }}>
                <XAxis type="number" domain={[0, 0.3]} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                <YAxis type="category" dataKey="feature" width={120} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                <ReferenceLine x={0.2} stroke={C.risk} strokeDasharray="4 4" />
                <Tooltip contentStyle={{ borderRadius: 8 }} />
                <Bar dataKey="psi" radius={[0, 4, 4, 0]} barSize={14}>{drift.map((d) => <Cell key={d.feature} fill={d.psi > 0.2 ? C.risk : C.brand} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="mb" title={sys ? t("Simuler une panne", "Simulate an outage") : t("Coût d'une heure de panne", "Cost of one hour of outage")} description={t("Le LLM est hors du chemin de décision : sa panne n'arrête pas la détection. Cadre : règlement DORA sur les incidents informatiques.", "The LLM is outside the decision path: its outage does not stop detection. Framework: the EU DORA regulation on ICT incidents.")}>
        <div className="card-body">
          {sys && <div className="grid g-2" style={{ marginBottom: 24 }}>
            <div className="toggle-row"><Switch checked={outage.detector} onChange={flip("detector")} label={t("Détecteur indisponible", "Detector unavailable")} /><div><b>{t("Détecteur indisponible", "Detector unavailable")}</b><p className="muted t-sm">{t("Bascule sur les règles de secours.", "Switches to fallback rules.")}</p></div></div>
            <div className="toggle-row"><Switch checked={outage.llm} onChange={flip("llm")} label={t("Assistant indisponible", "Assistant unavailable")} /><div><b>{t("VPS LLM indisponible", "LLM VPS unavailable")}</b><p className="muted t-sm">{t("Les alertes s'affichent avec le top-5 SHAP brut.", "Alerts are shown with their raw SHAP top-5.")}</p></div></div>
          </div>}
          {!sys && <div className="grid g-3">
            {[{ l: t("Tout accepter (fail-open)", "Accept everything (fail-open)"), v: cost.open, tn: "error" }, { l: t("Tout bloquer (fail-closed)", "Block everything (fail-closed)"), v: cost.closed, tn: "warning" }, { l: t("Mode dégradé (retenu)", "Degraded mode (chosen)"), v: cost.degraded, tn: "success" }].map((x) => (
              <div key={x.l} className="card" style={{ padding: 20, background: "var(--surface-2)" }}>
                <p className="muted t-sm">{x.l}</p>
                <div style={{ fontSize: 30, fontWeight: 600, marginTop: 4 }}><CountUp value={Math.round(x.v)} suffix=" €" /></div>
                <Badge tone={x.tn as "error"}>{t("par heure de panne · hypothèse", "per hour of outage · assumption")}</Badge>
              </div>
            ))}
          </div>}
        </div>
      </Card>

{!sys && (
      <Card title={t("Simulateur de ROI", "ROI simulator")} description={t("Formules du cahier des charges. Volume d'alertes mesuré (6 090 / mois), le reste est à justifier ; le gain de rappel vient de H1.", "Formulas from the specification. Alert volume is measured (6,090 / month); the rest are assumptions to justify; the recall gain comes from H1.")}>
        <div className="card-body grid g-2" style={{ gap: 40 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <Slider label={t("Alertes par an", "Alerts per year")} value={p.alerts} min={30000} max={150000} step={1000} onChange={set("alerts")} />
            <Slider label={t("Minutes gagnées par alerte", "Minutes saved per alert")} value={p.minSaved} min={0} max={6} step={0.5} onChange={set("minSaved")} />
            <Slider label={t("Minutes de relecture", "Review minutes")} value={p.review} min={0} max={2} step={0.25} onChange={set("review")} />
            <Slider label={t("Coût horaire analyste", "Analyst hourly cost")} value={p.rate} min={30} max={70} step={1} onChange={set("rate")} unit=" €" />
            <Slider label={t("Gain de rappel", "Recall gain")} value={p.recallGain} min={0} max={5} step={0.5} onChange={set("recallGain")} unit=" pts" />
            <Slider label={t("Perte moyenne par fraude", "Average loss per fraud")} value={p.loss} min={100} max={1500} step={50} onChange={set("loss")} unit=" €" />
            <Slider label={t("Mise en place", "Set-up")} value={p.setup} min={50000} max={200000} step={5000} onChange={set("setup")} unit=" €" />
            <Slider label={t("Exploitation par an", "Run cost per year")} value={p.run} min={10000} max={80000} step={5000} onChange={set("run")} unit=" €" />
          </div>
          <div>
            <div className="row" style={{ gap: 32, alignItems: "flex-end" }}>
              <div><p className="muted t-sm">{t("ROI année 1", "Year-1 ROI")}</p><motion.div key={Math.round(r.roi)} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="roi-hero" style={{ color: r.roi >= 0 ? "var(--success-700)" : "var(--error-700)" }}>{r.roi > 0 ? "+" : ""}{Math.round(r.roi)} %</motion.div></div>
              <div><p className="muted t-sm">{t("Retour sur investissement", "Payback")}</p><div style={{ fontSize: 30, fontWeight: 600 }}>{r.payback ? `${r.payback.toFixed(0)} ${t("mois", "months")}` : "—"}</div></div>
            </div>
            <div className="divider" />
            <dl className="kv">
              <dt>{t("Temps analyste gagné", "Analyst time saved")}</dt><dd>{eur(r.gross)}</dd>
              <dt>{t("Relecture des explications", "Reviewing explanations")}</dt><dd>− {eur(r.review)}</dd>
              <dt>{t("Fraudes supplémentaires évitées", "Additional frauds prevented")}</dt><dd>+ {eur(r.fraud)}</dd>
              <dt><b style={{ color: "var(--text)" }}>{t("Gain net annuel", "Net annual gain")}</b></dt><dd><b>{eur(r.net)}</b></dd>
              <dt>{t("Coût année 1", "Year-1 cost")}</dt><dd>{eur(r.total)}</dd>
            </dl>
            <div className="divider" />
            <p className="muted t-sm"><ShieldCheck size={14} style={{ verticalAlign: -2 }} /> {t("Hypothèses à sourcer dans la note business (M1).", "Assumptions to source in the business note (M1).")}</p>
          </div>
        </div>
      </Card>
      )}
    </Page>
  );
}
