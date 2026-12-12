import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Card, COLORS, PageHeader, Table } from "../components/ui";
import { distribution, generators } from "../demo/data";

export default function SyntheticLab() {
  return (
    <>
      <PageHeader title="Lab synthétique" subtitle="Chaque jeu de fraudes générées passe des quality gates avant d'entraîner le détecteur" />
      <Card title="Quality gates par générateur">
        <Table
          head={["Générateur", "Famille", "Fidélité", "Réalisme (AUC réel / synth.)", "Diversité", "Confidentialité", "Verdict"]}
          rows={generators.map((g) => [
            <b key="n">{g.name}</b>,
            g.family,
            <Badge key="f" tone="ok">{g.fidelity}</Badge>,
            <Badge key="r" tone={g.realism <= 0.65 ? "ok" : "ko"}>{g.realism.toFixed(2).replace(".", ",")}</Badge>,
            <Badge key="d" tone={g.diversity === "OK" ? "ok" : "ko"}>{g.diversity}</Badge>,
            <Badge key="p" tone="ok">{g.privacy}</Badge>,
            <span key="v"><Badge tone={g.verdict === "ACCEPTÉ" ? "ok" : "ko"}>{g.verdict}</Badge> <span className="muted small">{g.reason}</span></span>,
          ])}
        />
        <p className="muted small">Règle de réalisme : un classifieur ne doit pas distinguer le synthétique du réel (AUC ≤ 0,65). Seuils calibrés sur l'écart réel ↔ réel.</p>
      </Card>
      <Card title="Distribution de name_email_similarity — fraudes réelles vs TabDDPM (%)">
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={distribution}>
            <CartesianGrid vertical={false} stroke={COLORS.line} />
            <XAxis dataKey="bin" tickLine={false} />
            <YAxis tickLine={false} axisLine={false} width={32} />
            <Tooltip />
            <Legend />
            <Bar dataKey="real" name="réel" fill={COLORS.ink} radius={[3, 3, 0, 0]} />
            <Bar dataKey="synth" name="TabDDPM" fill={COLORS.orange} radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
    </>
  );
}
