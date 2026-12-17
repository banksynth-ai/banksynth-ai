import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Cpu, Database, Gauge, Server, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Outage } from "../App";
import { drift, latency } from "../demo/data";
import { errorText } from "../backend";
import { simulateOutage, useSupervision } from "../live";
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
  const { toast, log, notify, t, lang } = useApp();
  const live = useSupervision(); // null in demo mode
  const metrics = live?.metrics, health = live?.health;
  const [p, setP] = useState({ alerts: 73080, minSaved: 3, review: 0.5, explained: 83.3, rate: 45, frauds: 16540, recallGain: 0, loss: 500, setup: 120000, run: 40000 });
  const set = (k: keyof typeof p) => (v: number) => setP({ ...p, [k]: v });
  const r = useMemo(() => {
    const explained = p.alerts * p.explained / 100; // no verified explanation, no time saved
    const gross = (explained * p.minSaved / 60) * p.rate, review = (explained * p.review / 60) * p.rate, fraud = p.frauds * (p.recallGain / 100) * p.loss;
    const net = gross - review + fraud, total = p.setup + p.run;
    return { gross, review, fraud, net, total, roi: ((net - total) / total) * 100, payback: net - p.run > 0 ? (p.setup / (net - p.run)) * 12 : null };
  }, [p]);
  // Coût d'une heure de panne, méthode M1 (docs/m1/continuite.md), avec les valeurs mesurées :
  // 1 000 000 de demandes sur 8 mois, 1,103 % de fraudes, règles de secours (M3, mois 6)
  // qui retrouvent 44,5 % des fraudes en revoyant 9,3 % des demandes. 500 €, 300 €, 20 % et 45 €/h restent des hypothèses.
  const perHour = 1_000_000 / (8 * 730), fraudRate = 0.01103;
  const rules = { recall: 0.44482758620689655, reviewed: 0.09266141557577103 }; // experiments/m3/regles_secours.json
  const cost = { open: perHour * fraudRate * 500, closed: perHour * (1 - fraudRate) * 0.2 * 300, degraded: (1 - rules.recall) * perHour * fraudRate * 500 + perHour * rules.reviewed * (10 / 60) * 45 };

  const { can } = useAuth();
  const flip = (k: keyof Outage) => async (v: boolean) => {
    if (!can("simulate_outage")) { toast({ tone: "warning", title: t("Action non autorisée", "Action not allowed"), body: t("Votre rôle consulte cette page en lecture seule.", "Your role views this page read-only.") }); return; }
    if (live) {
      try { await simulateOutage(k, v); } catch (e) { toast({ tone: "error", title: errorText(e, lang) }); return; }
      live.refresh();
    }
    setOutage({ ...outage, [k]: v });
    log({ actor: "Monitoring", action: `${k === "detector" ? "détecteur" : "assistant LLM"} ${v ? "indisponible (simulation)" : "rétabli"}`, target: "système", status: v ? "escaladé" : "info" });
    toast({ tone: v ? "warning" : "success", title: v ? t("Panne simulée", "Outage simulated") : t("Service rétabli", "Service restored"), body: v ? t("Le mode dégradé est actif dans toute la console.", "Degraded mode is active across the console.") : t("Retour au fonctionnement normal.", "Back to normal operation.") });
    if (v) notify({ title: `${k === "detector" ? "Détecteur" : "Assistant LLM"} indisponible`, body: "Mode dégradé activé (simulation).", en: { title: `${k === "detector" ? "Detector" : "LLM assistant"} unavailable`, body: "Degraded mode on (simulation)." }, to: "/ops", tone: "error" });
  };
  const score = metrics?.latences["POST /score"], expl = metrics?.latences["POST /explain"];
  const measured = (l?: { n: number; p95_ms: number }) => (!live ? t("Données d'exemple", "Example data") : l ? `p95 ${Math.round(l.p95_ms).toLocaleString("fr-FR")} ms · ${l.n} ${t("requêtes", "requests")}` : t("aucune requête mesurée", "no request measured"));
  const services: { name: string; desc: string; icon: LucideIcon; down: boolean; state: string }[] = [
    { name: t("Détecteur LightGBM", "LightGBM detector"), desc: health?.services.detecteur.version ?? "/score", icon: Gauge, down: outage.detector, state: measured(score) },
    { name: t("Assistant LLM", "LLM assistant"), desc: "Ollama · Qwen 1.5B + Mistral 7B", icon: Cpu, down: outage.llm, state: measured(expl) },
    { name: "API FastAPI", desc: "/explain · /health · /metrics", icon: Server, down: !!live && !live.reachable, state: live ? `${Object.values(metrics?.latences ?? {}).reduce((a, l) => a + l.erreurs_5xx, 0)} ${t("erreur(s) serveur", "server error(s)")}` : measured() },
    { name: t("Base de données", "Database"), desc: t("alertes, explications, journal", "alerts, explanations, log"), icon: Database, down: health?.services.base.etat === "panne", state: live ? `${metrics?.detection.ecritures_perdues ?? 0} ${t("écriture(s) perdue(s)", "lost write(s)")}` : measured() },
  ];
  const routes = Object.entries(metrics?.latences ?? {}).filter(([r]) => /score|explain|alerts|metrics|health/.test(r)).sort((a, b) => b[1].n - a[1].n).slice(0, 6);
  const driftRows = live
    ? Object.entries(metrics?.derive.variables ?? {}).map(([feature, d]) => ({ feature, psi: d.psi })).sort((a, b) => b.psi - a.psi).slice(0, 6)
    : drift;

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
              <p className="t-xs muted" style={{ marginTop: 8 }}><b style={{ color: "var(--text)" }}>{s.state}</b></p>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid g-2 mb">
        {live ? (
          <Card title={t("Latence par route", "Latency by route")} description={t("Mesurée par l'API depuis son démarrage. Seuil d'alerte de /score : 800 ms.", "Measured by the API since it started. Alert threshold for /score: 800 ms.")}>
            {routes.length === 0 ? <p className="muted t-sm card-body">{t("Aucune requête mesurée pour l'instant.", "No request measured yet.")}</p> : (
              <div className="table-wrap"><table>
                <thead><tr><th>Route</th><th>{t("Requêtes", "Requests")}</th><th>p50</th><th>p95</th><th>{t("Erreurs", "Errors")}</th></tr></thead>
                <tbody>{routes.map(([r, l]) => <tr key={r}><td className="mono">{r}</td><td className="num">{l.n}</td><td className="num">{l.p50_ms} ms</td><td className="num">{l.p95_ms} ms</td><td className="num">{l.erreurs_5xx}</td></tr>)}</tbody>
              </table></div>)}
          </Card>
        ) : (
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
        )}
        <Card title={t("Dérive des données (PSI)", "Data drift (PSI)")} description={t("Au-delà de 0,2, le détecteur doit être réentraîné.", "Above 0.2, the detector must be retrained.")}>
          <div className="card-body">
            {driftRows.length === 0 ? <p className="muted t-sm">{t("Pas encore assez de demandes : il en faut 500.", "Not enough applications yet: 500 are needed.")}</p> : <ResponsiveContainer width="100%" height={220}>
              <BarChart data={driftRows} layout="vertical" margin={{ left: 8 }}>
                <XAxis type="number" domain={[0, live ? "auto" : 0.3]} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                <YAxis type="category" dataKey="feature" width={live ? 170 : 120} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                <ReferenceLine x={0.2} stroke={C.risk} strokeDasharray="4 4" />
                <Tooltip contentStyle={{ borderRadius: 8 }} />
                <Bar dataKey="psi" radius={[0, 4, 4, 0]} barSize={14}>{driftRows.map((d) => <Cell key={d.feature} fill={d.psi > 0.2 ? C.risk : C.brand} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>}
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
                <Badge tone={x.tn as "error"}>{t("par heure de panne · calculé", "per hour of outage · calculated")}</Badge>
              </div>
            ))}
          </div>}
        </div>
      </Card>

{!sys && (
      <Card title={t("Simulateur de ROI", "ROI simulator")} description={t("Formules du cahier des charges. Volume d'alertes mesuré par l'équipe (6 090 / mois), le reste est une hypothèse à justifier ; le gain de rappel mesuré est nul (H1 rejetée).", "Formulas from the specification. Alert volume is measured (6,090 / month); the rest are assumptions to justify; the measured recall gain is zero (H1 rejected).")}>
        <div className="card-body grid g-2" style={{ gap: 40 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <Slider label={t("Alertes par an", "Alerts per year")} value={p.alerts} min={30000} max={150000} step={1000} onChange={set("alerts")} />
            <Slider label={t("Minutes gagnées par alerte", "Minutes saved per alert")} value={p.minSaved} min={0} max={6} step={0.5} onChange={set("minSaved")} />
            <Slider label={t("Alertes avec explication vérifiée", "Alerts with a verified explanation")} value={p.explained} min={0} max={100} step={0.1} onChange={set("explained")} unit=" %" />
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
