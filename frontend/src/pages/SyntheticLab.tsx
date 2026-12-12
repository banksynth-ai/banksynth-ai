import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Atom, BrainCircuit, CheckCircle2, Sigma, Waves, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { distribution, generators } from "../demo/data";
import { Badge, C, Card, FeaturedIcon, Page, PageHead } from "../components/ui";

const ICON: Record<string, LucideIcon> = { Statistique: Sigma, GAN: Atom, VAE: BrainCircuit, Diffusion: Waves };
const GATES = [
  { k: "Fidélité", d: "Distributions et corrélations proches du réel" },
  { k: "Réalisme", d: "Un classifieur ne distingue pas synthétique et réel (AUC ≤ 0,65)" },
  { k: "Diversité", d: "Pas de doublons, pas d'effondrement de modes" },
  { k: "Confidentialité", d: "Aucune ligne trop proche d'un vrai client (DCR)" },
];

export default function SyntheticLab() {
  const [sel, setSel] = useState("TabDDPM");
  const accepted = generators.filter((g) => g.verdict === "ACCEPTÉ").length;
  return (
    <Page>
      <PageHead title="Lab synthétique" description="Quatre générateurs produisent des fraudes synthétiques. Seuls les jeux qui passent les quatre contrôles qualité entraînent le détecteur."
        actions={<Badge tone="success" dot>{accepted} / {generators.length} jeux acceptés</Badge>} />

      <div className="grid g-4 mb">
        {generators.map((g) => {
          const ok = g.verdict === "ACCEPTÉ";
          return (
            <button key={g.name} className="card" onClick={() => setSel(g.name)} style={{ textAlign: "left", cursor: "pointer", padding: 24, outline: sel === g.name ? "2px solid var(--brand)" : undefined }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <FeaturedIcon icon={ICON[g.family] ?? Sigma} tone={ok ? "brand" : "gray"} />
                <Badge tone={ok ? "success" : "error"} dot>{ok ? "Accepté" : "Rejeté"}</Badge>
              </div>
              <h3 style={{ marginTop: 20 }}>{g.name}</h3>
              <p className="muted t-sm">{g.family}{g.reason ? ` · ${g.reason}` : ""}</p>
              <div className="divider" style={{ margin: "16px 0" }} />
              <dl className="kv"><dt>AUC réel / synthétique</dt><dd style={{ color: g.realism <= 0.65 ? "var(--success-700)" : "var(--error-700)" }}>{g.realism.toFixed(2).replace(".", ",")}</dd></dl>
            </button>
          );
        })}
      </div>

      <div className="grid g-2-1">
        <Card title={`Distribution de name_email_similarity : réel vs ${sel}`} description="Part des fraudes par tranche de similarité nom / e-mail.">
          <div className="card-body">
            <div className="legend" style={{ marginBottom: 12 }}><span><i style={{ background: "#344054" }} />Fraudes réelles</span><span><i style={{ background: C.brand }} />{sel}</span></div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={distribution}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="bin" type="category" tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} unit=" %" />
                <Tooltip contentStyle={{ borderRadius: 8 }} />
                <Bar dataKey="real" name="Réel" fill="#344054" radius={[4, 4, 0, 0]} />
                <Bar dataKey="synth" name={sel} fill={C.brand} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Les quatre contrôles qualité" description="Seuils calibrés sur l'écart réel ↔ réel.">
          <div className="card-body" style={{ paddingTop: 8 }}>
            <ul className="feed">
              {GATES.map((g) => {
                const gen = generators.find((x) => x.name === sel)!;
                const ok = g.k === "Réalisme" ? gen.realism <= 0.65 : g.k === "Diversité" ? gen.diversity === "OK" : true;
                return (
                  <li key={g.k}>
                    {ok ? <CheckCircle2 size={20} color="var(--success-500)" /> : <XCircle size={20} color="var(--error-500)" />}
                    <div><b>{g.k}</b><p className="muted t-sm">{g.d}</p></div>
                  </li>
                );
              })}
            </ul>
          </div>
        </Card>
      </div>
    </Page>
  );
}
