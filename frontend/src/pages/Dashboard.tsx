import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BellRing, Scale, ShieldCheck, Target } from "lucide-react";
import { Card, COLORS, Kpi, PageHeader, Table } from "../components/ui";
import { fraudByMonth, kpis, partitions } from "../demo/data";

export default function Dashboard() {
  return (
    <>
      <PageHeader title="Vue d'ensemble" subtitle="Bank Account Fraud (Feedzai, NeurIPS 2022) — variante Base, environ 1 million de demandes sur 8 mois" />
      <div className="kpi-row">
        <Kpi icon={BellRing} value={kpis.alertsMonth.toLocaleString("fr-FR")} label="alertes sur le mois 6 au seuil de 5 % FPR" status="mesuré" />
        <Kpi icon={Target} value={`${kpis.trueFraudShare.toString().replace(".", ",")} %`} label="de vraies fraudes parmi ces alertes" status="mesuré" tone="orange" />
        <Kpi icon={Scale} value={kpis.fprRatioAge.toString().replace(".", ",")} label="ratio de faux positifs < 50 ans / ≥ 50 ans" status="mesuré · seuil usuel 0,8" tone="gold" />
        <Kpi icon={ShieldCheck} value={kpis.verifierTests} label="tests unitaires du vérificateur" status="mesuré" tone="teal" />
      </div>
      <div className="grid-2">
        <Card title="Taux de fraude par mois (%)">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={fraudByMonth}>
              <CartesianGrid vertical={false} stroke={COLORS.line} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} stroke={COLORS.axis} fontSize={12} />
              <YAxis tickLine={false} axisLine={false} width={32} stroke={COLORS.axis} fontSize={12} />
              <Tooltip />
              <Bar dataKey="rate" name="taux de fraude" fill={COLORS.ink} radius={[4, 4, 0, 0]} barSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Découpage temporel (sans fuite)">
          <Table head={["Partie", "Mois", "Usage"]} rows={partitions.map((p) => [<b key="n">{p.name}</b>, p.months, p.use])} />
          <p className="muted small">Les générateurs ne voient jamais la validation ni le test. Le test n'est ouvert qu'une fois.</p>
        </Card>
      </div>
    </>
  );
}
