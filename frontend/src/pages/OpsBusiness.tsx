import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Cpu, Database, Gauge, Server, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Outage } from "../App";
import { drift, latency } from "../demo/data";
import { Badge, C, Card, CountUp, FeaturedIcon, Page, PageHead, Switch } from "../components/ui";
import { useApp } from "../state";

const eur = (x: number) => `${Math.round(x).toLocaleString("fr-FR")} €`;

function Slider({ label, value, min, max, step, onChange, unit = "" }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <label style={{ display: "block" }}>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}><span className="t-sm" style={{ color: "var(--text-2)", fontWeight: 500 }}>{label}</span><b className="num t-sm">{value.toLocaleString("fr-FR")}{unit}</b></div>
      <input className="range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export default function OpsBusiness({ outage, setOutage }: { outage: Outage; setOutage: (o: Outage) => void }) {
  const { toast, log } = useApp();
  const [p, setP] = useState({ alerts: 73080, minSaved: 3, review: 0.5, rate: 45, frauds: 14200, recallGain: 2, loss: 500, setup: 120000, run: 40000 });
  const set = (k: keyof typeof p) => (v: number) => setP({ ...p, [k]: v });
  const r = useMemo(() => {
    const gross = (p.alerts * p.minSaved / 60) * p.rate, review = (p.alerts * p.review / 60) * p.rate, fraud = p.frauds * (p.recallGain / 100) * p.loss;
    const net = gross - review + fraud, total = p.setup + p.run;
    return { gross, review, fraud, net, total, roi: ((net - total) / total) * 100, payback: net - p.run > 0 ? (p.setup / (net - p.run)) * 12 : null };
  }, [p]);
  const perHour = 1_293_000 / 8760;
  const cost = { open: perHour * 0.011 * 500, closed: perHour * 0.989 * 0.2 * 300, degraded: 0.4 * perHour * 0.011 * 500 + perHour * 0.1 * (10 / 60) * 45 };

  const flip = (k: keyof Outage) => (v: boolean) => {
    setOutage({ ...outage, [k]: v });
    log({ actor: "Monitoring", action: `${k === "detector" ? "détecteur" : "assistant LLM"} ${v ? "indisponible (simulation)" : "rétabli"}`, target: "système", status: v ? "escaladé" : "info" });
    toast({ tone: v ? "warning" : "success", title: v ? "Panne simulée" : "Service rétabli", body: v ? "Le mode dégradé est actif dans toute la console." : "Retour au fonctionnement normal." });
  };
  const services: { name: string; desc: string; icon: LucideIcon; down: boolean; uptime: string }[] = [
    { name: "Détecteur LightGBM", desc: "/score · p95 430 ms", icon: Gauge, down: outage.detector, uptime: "99,95 %" },
    { name: "Assistant LLM", desc: "Ollama · Qwen 1.5B + Mistral 7B", icon: Cpu, down: outage.llm, uptime: "99,4 %" },
    { name: "API FastAPI", desc: "/explain · /health · /metrics", icon: Server, down: false, uptime: "99,98 %" },
    { name: "PostgreSQL", desc: "alertes, explications, journal", icon: Database, down: false, uptime: "100 %" },
  ];

  return (
    <Page>
      <PageHead title="Exploitation et ROI" description="Surveiller le système, simuler une panne et chiffrer la valeur créée pour l'équipe fraude." />

      <div className="grid g-4 mb">
        {services.map((s) => (
          <Card key={s.name}>
            <div className="card-body">
              <div className="row" style={{ justifyContent: "space-between" }}><FeaturedIcon icon={s.icon} tone={s.down ? "error" : "success"} /><Badge tone={s.down ? "error" : "success"} dot>{s.down ? "Indisponible" : "Opérationnel"}</Badge></div>
              <h3 style={{ marginTop: 16 }}>{s.name}</h3>
              <p className="muted t-sm">{s.desc}</p>
              <p className="t-xs muted" style={{ marginTop: 8 }}>Disponibilité 30 j : <b style={{ color: "var(--text)" }}>{s.uptime}</b></p>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid g-2 mb">
        <Card title="Latence p95 de /score" description="Seuil d'alerte à 800 ms.">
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
        <Card title="Dérive des données (PSI)" description="Au-delà de 0,2, le détecteur doit être réentraîné.">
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

      <Card className="mb" title="Simuler une panne" description="Le LLM est hors du chemin de décision : sa panne n'arrête pas la détection. Cadre : règlement DORA sur les incidents informatiques.">
        <div className="card-body">
          <div className="grid g-2" style={{ marginBottom: 24 }}>
            <div className="toggle-row"><Switch checked={outage.detector} onChange={flip("detector")} label="Détecteur indisponible" /><div><b>Détecteur indisponible</b><p className="muted t-sm">Bascule sur les règles de secours.</p></div></div>
            <div className="toggle-row"><Switch checked={outage.llm} onChange={flip("llm")} label="Assistant indisponible" /><div><b>VPS LLM indisponible</b><p className="muted t-sm">Les alertes s'affichent avec le top-5 SHAP brut.</p></div></div>
          </div>
          <div className="grid g-3">
            {[{ l: "Tout accepter (fail-open)", v: cost.open, t: "error" }, { l: "Tout bloquer (fail-closed)", v: cost.closed, t: "warning" }, { l: "Mode dégradé (retenu)", v: cost.degraded, t: "success" }].map((x) => (
              <div key={x.l} className="card" style={{ padding: 20, background: "var(--surface-2)" }}>
                <p className="muted t-sm">{x.l}</p>
                <div style={{ fontSize: 30, fontWeight: 600, marginTop: 4 }}><CountUp value={Math.round(x.v)} suffix=" €" /></div>
                <Badge tone={x.t as "error"}>par heure de panne · hypothèse</Badge>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card title="Simulateur de ROI" description="Formules du cahier des charges. Volume d'alertes mesuré (6 090 / mois), le reste est à justifier ; le gain de rappel vient de H1.">
        <div className="card-body grid g-2" style={{ gap: 40 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <Slider label="Alertes par an" value={p.alerts} min={30000} max={150000} step={1000} onChange={set("alerts")} />
            <Slider label="Minutes gagnées par alerte" value={p.minSaved} min={0} max={6} step={0.5} onChange={set("minSaved")} />
            <Slider label="Minutes de relecture" value={p.review} min={0} max={2} step={0.25} onChange={set("review")} />
            <Slider label="Coût horaire analyste" value={p.rate} min={30} max={70} step={1} onChange={set("rate")} unit=" €" />
            <Slider label="Gain de rappel" value={p.recallGain} min={0} max={5} step={0.5} onChange={set("recallGain")} unit=" pts" />
            <Slider label="Perte moyenne par fraude" value={p.loss} min={100} max={1500} step={50} onChange={set("loss")} unit=" €" />
            <Slider label="Mise en place" value={p.setup} min={50000} max={200000} step={5000} onChange={set("setup")} unit=" €" />
            <Slider label="Exploitation par an" value={p.run} min={10000} max={80000} step={5000} onChange={set("run")} unit=" €" />
          </div>
          <div>
            <div className="row" style={{ gap: 32, alignItems: "flex-end" }}>
              <div><p className="muted t-sm">ROI année 1</p><motion.div key={Math.round(r.roi)} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="roi-hero" style={{ color: r.roi >= 0 ? "var(--success-700)" : "var(--error-700)" }}>{r.roi > 0 ? "+" : ""}{Math.round(r.roi)} %</motion.div></div>
              <div><p className="muted t-sm">Retour sur investissement</p><div style={{ fontSize: 30, fontWeight: 600 }}>{r.payback ? `${r.payback.toFixed(0)} mois` : "—"}</div></div>
            </div>
            <div className="divider" />
            <dl className="kv">
              <dt>Temps analyste gagné</dt><dd>{eur(r.gross)}</dd>
              <dt>Relecture des explications</dt><dd>− {eur(r.review)}</dd>
              <dt>Fraudes supplémentaires évitées</dt><dd>+ {eur(r.fraud)}</dd>
              <dt><b style={{ color: "var(--text)" }}>Gain net annuel</b></dt><dd><b>{eur(r.net)}</b></dd>
              <dt>Coût année 1</dt><dd>{eur(r.total)}</dd>
            </dl>
            <div className="divider" />
            <p className="muted t-sm"><ShieldCheck size={14} style={{ verticalAlign: -2 }} /> Hypothèses à sourcer dans la note business (M1).</p>
          </div>
        </div>
      </Card>
    </Page>
  );
}
