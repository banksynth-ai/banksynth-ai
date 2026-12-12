import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Outage } from "../App";
import { Card, COLORS, Kpi, PageHeader } from "../components/ui";
import { drift, latency } from "../demo/data";

const eur = (x: number) => `${Math.round(x).toLocaleString("fr-FR")} €`;

function Slider({ label, value, min, max, step, onChange, unit = "" }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <b>{value.toLocaleString("fr-FR")}{unit}</b>
    </label>
  );
}

export default function OpsBusiness({ outage, setOutage }: { outage: Outage; setOutage: (o: Outage) => void }) {
  const [p, setP] = useState({ alerts: 73080, minSaved: 3, review: 0.5, rate: 45, frauds: 14200, recallGain: 2, loss: 500, setup: 120000, run: 40000 });
  const set = (k: keyof typeof p) => (v: number) => setP({ ...p, [k]: v });
  const r = useMemo(() => {
    const gross = (p.alerts * p.minSaved / 60) * p.rate;
    const review = (p.alerts * p.review / 60) * p.rate;
    const fraud = p.frauds * (p.recallGain / 100) * p.loss;
    const net = gross - review + fraud;
    const total = p.setup + p.run;
    return { gross, review, fraud, net, total, roi: ((net - total) / total) * 100, payback: net - p.run > 0 ? (p.setup / (net - p.run)) * 12 : null };
  }, [p]);
  const perHour = 1_293_000 / 8760;
  const downCost = { open: perHour * 0.011 * 500, closed: perHour * 0.989 * 0.2 * 300, degraded: 0.4 * perHour * 0.011 * 500 + perHour * 0.1 * (10 / 60) * 45 };

  return (
    <>
      <PageHeader title="Exploitation et ROI" subtitle="Surveiller le système, tester une panne, chiffrer la valeur" />
      <div className="grid-2">
        <Card title="Latence p95 de /score (ms)">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={latency}>
              <CartesianGrid vertical={false} stroke={COLORS.line} />
              <XAxis dataKey="day" tickLine={false} />
              <YAxis tickLine={false} axisLine={false} width={40} />
              <ReferenceLine y={800} stroke={COLORS.orange} strokeDasharray="4 4" />
              <Tooltip />
              <Line dataKey="p95" stroke={COLORS.ink} dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Dérive des données (PSI, seuil 0,2)">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={drift} layout="vertical">
              <XAxis type="number" tickLine={false} domain={[0, 0.3]} />
              <YAxis type="category" dataKey="feature" width={120} tickLine={false} />
              <ReferenceLine x={0.2} stroke={COLORS.orange} strokeDasharray="4 4" />
              <Tooltip />
              <Bar dataKey="psi">{drift.map((d) => <Cell key={d.feature} fill={d.psi > 0.2 ? COLORS.orange : COLORS.teal} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card title="Simuler une panne">
        <div className="outage">
          <label className="toggle"><input type="checkbox" checked={outage.detector} onChange={(e) => setOutage({ ...outage, detector: e.target.checked })} /> Détecteur indisponible</label>
          <label className="toggle"><input type="checkbox" checked={outage.llm} onChange={(e) => setOutage({ ...outage, llm: e.target.checked })} /> VPS LLM indisponible (A et B)</label>
        </div>
        <div className="kpi-row">
          <Kpi value={eur(downCost.open)} label="par heure si tout est accepté (fail-open)" status="hypothèse" tone="orange" />
          <Kpi value={eur(downCost.closed)} label="par heure si tout est bloqué (fail-closed)" status="hypothèse" />
          <Kpi value={eur(downCost.degraded)} label="par heure en mode dégradé (retenu)" status="hypothèse" tone="teal" />
        </div>
        <p className="muted small">Le LLM est hors du chemin de décision : sa panne n'arrête pas le détecteur. Une panne du détecteur bascule sur les règles de secours. Cadre : règlement DORA (incidents informatiques).</p>
      </Card>

      <Card title="Simulateur de ROI (formules du cahier des charges)">
        <div className="grid-2">
          <div className="sliders">
            <Slider label="Alertes par an" value={p.alerts} min={30000} max={150000} step={1000} onChange={set("alerts")} />
            <Slider label="Minutes gagnées par alerte" value={p.minSaved} min={0} max={6} step={0.5} onChange={set("minSaved")} />
            <Slider label="Minutes de relecture" value={p.review} min={0} max={2} step={0.25} onChange={set("review")} />
            <Slider label="Coût horaire analyste" value={p.rate} min={30} max={70} step={1} onChange={set("rate")} unit=" €" />
            <Slider label="Gain de rappel (points)" value={p.recallGain} min={0} max={5} step={0.5} onChange={set("recallGain")} />
            <Slider label="Perte moyenne par fraude" value={p.loss} min={100} max={1500} step={50} onChange={set("loss")} unit=" €" />
            <Slider label="Mise en place" value={p.setup} min={50000} max={200000} step={5000} onChange={set("setup")} unit=" €" />
            <Slider label="Exploitation par an" value={p.run} min={10000} max={80000} step={5000} onChange={set("run")} unit=" €" />
          </div>
          <div>
            <div className="kpi-row two">
              <Kpi value={`${r.roi > 0 ? "+" : ""}${Math.round(r.roi)} %`} label="ROI année 1" tone={r.roi > 0 ? "teal" : "orange"} />
              <Kpi value={r.payback ? `${r.payback.toFixed(0)} mois` : "—"} label="délai de retour" />
            </div>
            <table className="roi-table">
              <tbody>
                <tr><td>Temps analyste gagné</td><td>{eur(r.gross)}</td></tr>
                <tr><td>Relecture des explications</td><td>− {eur(r.review)}</td></tr>
                <tr><td>Fraudes supplémentaires évitées</td><td>+ {eur(r.fraud)}</td></tr>
                <tr className="strong"><td>Gain net annuel</td><td>{eur(r.net)}</td></tr>
                <tr><td>Coût année 1</td><td>{eur(r.total)}</td></tr>
              </tbody>
            </table>
            <p className="muted small">Volume d'alertes calculé à partir de la mesure (6 090 par mois). Les autres valeurs sont des hypothèses à justifier. Le gain de rappel est ce que mesure H1.</p>
          </div>
        </div>
      </Card>
    </>
  );
}
