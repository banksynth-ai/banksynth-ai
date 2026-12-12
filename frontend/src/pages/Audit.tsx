import { useMemo, useState } from "react";
import { Download, ScrollText, Search } from "lucide-react";
import { Avatar, Badge, ButtonGroup, Card, downloadCsv, Empty, FeaturedIcon, Page, PageHead } from "../components/ui";
import type { Tone } from "../components/ui";
import { useApp } from "../state";

const TONE: Record<string, Tone> = { ok: "success", "refusé": "error", "escaladé": "warning", info: "blue" };
const PAGE = 8;

export default function Audit() {
  const { audit, toast } = useApp();
  const [q, setQ] = useState("");
  const [f, setF] = useState<"all" | "refusé" | "escaladé" | "ok">("all");
  const [page, setPage] = useState(1);
  const rows = useMemo(() => audit.filter((e) => (f === "all" || e.status === f) && (!q || `${e.actor} ${e.action} ${e.target}`.toLowerCase().includes(q.toLowerCase()))), [audit, f, q]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = rows.slice((page - 1) * PAGE, page * PAGE);

  return (
    <Page>
      <PageHead title="Journal d'audit" description="Chaque explication, appel d'outil, refus et décision humaine, horodaté. C'est la trace attendue par la conformité."
        actions={<button className="btn" onClick={() => { downloadCsv("journal_audit.csv", rows as unknown as Record<string, unknown>[]); toast({ tone: "success", title: "Journal exporté", body: `${rows.length} lignes dans journal_audit.csv.` }); }}><Download size={18} />Exporter en CSV</button>} />
      <Card>
        <div className="card-head" style={{ alignItems: "center" }}>
          <ButtonGroup size="sm" value={f} onChange={(v) => { setF(v); setPage(1); }} options={[{ value: "all", label: "Tout" }, { value: "ok", label: "Réussis" }, { value: "refusé", label: "Refusés" }, { value: "escaladé", label: "Escaladés" }]} />
          <label className="input sm" style={{ width: 320 }}><Search size={18} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Acteur, action ou alerte" /></label>
        </div>
        {view.length === 0 ? <Empty icon={ScrollText} title="Aucune entrée" text="Aucune ligne ne correspond à ce filtre." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Heure</th><th>Acteur</th><th>Action</th><th>Cible</th><th>Statut</th></tr></thead>
              <tbody>
                {view.map((e) => (
                  <tr key={e.id}>
                    <td className="num">{e.time}</td>
                    <td><div className="cell-id">{e.actor.startsWith("Malek") ? <Avatar name={e.actor} size="sm" tone="brand" /> : <FeaturedIcon icon={ScrollText} tone="gray" />}<b>{e.actor}</b></div></td>
                    <td><span className={/^[a-z_]+$/.test(e.action) ? "mono" : ""}>{e.action}</span></td>
                    <td><Badge tone="gray">{e.target}</Badge></td>
                    <td><Badge tone={TONE[e.status]} dot>{e.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="card-foot">
          <button className="btn sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Précédent</button>
          <div className="pager">{Array.from({ length: pages }, (_, i) => <button key={i} aria-current={page === i + 1} onClick={() => setPage(i + 1)}>{i + 1}</button>)}</div>
          <button className="btn sm" disabled={page === pages} onClick={() => setPage(page + 1)}>Suivant</button>
        </div>
      </Card>
    </Page>
  );
}
