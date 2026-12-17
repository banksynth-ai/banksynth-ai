import { useMemo, useState } from "react";
import { Download, ScrollText, Search } from "lucide-react";
import { Avatar, Badge, ButtonGroup, Card, downloadCsv, Empty, FeaturedIcon, Page, PageHead } from "../components/ui";
import type { Tone } from "../components/ui";
import { useApp } from "../state";
import { useAuth } from "../auth";

const SYSTEM_ACTORS = ["Assistant", "Agent", "Règles", "Rules", "Monitoring", "Détecteur", "Detector", "Système", "System"];
const TONE: Record<string, Tone> = { ok: "success", "refusé": "error", "escaladé": "warning", info: "blue" };
const PAGE = 8;

export default function Audit() {
  const { audit: all, toast, t, me } = useApp();
  const { can } = useAuth();
  // An analyst sees only their own actions; supervisors, auditors and admins see everything.
  const audit = useMemo(() => (can("view_all_audit") ? all : all.filter((e) => e.actor === me.name)), [all, can, me.name]);
  const [q, setQ] = useState("");
  const [f, setF] = useState<"all" | "refusé" | "escaladé" | "ok">("all");
  const [page, setPage] = useState(1);
  const rows = useMemo(() => audit.filter((e) => (f === "all" || e.status === f) && (!q || `${e.actor} ${e.action} ${e.target}`.toLowerCase().includes(q.toLowerCase()))), [audit, f, q]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = rows.slice((page - 1) * PAGE, page * PAGE);

  return (
    <Page>
      <PageHead title={t("Journal d'audit", "Audit log")} description={t("Chaque explication, appel d'outil, refus et décision humaine, horodaté. C'est la trace attendue par la conformité.", "Every explanation, tool call, refusal and human decision, timestamped. This is the trail compliance expects.")}
        actions={can("export_audit") && <button className="btn" onClick={() => { downloadCsv("journal_audit.csv", rows as unknown as Record<string, unknown>[]); toast({ tone: "success", title: t("Journal exporté", "Log exported"), body: t(`${rows.length} lignes dans journal_audit.csv.`, `${rows.length} rows in journal_audit.csv.`) }); }}><Download size={18} />{t("Exporter en CSV", "Export to CSV")}</button>} />
      <Card>
        <div className="card-head" style={{ alignItems: "center" }}>
          <ButtonGroup size="sm" value={f} onChange={(v) => { setF(v); setPage(1); }} options={[{ value: "all", label: t("Tout", "All") }, { value: "ok", label: t("Réussis", "Succeeded") }, { value: "refusé", label: t("Refusés", "Refused") }, { value: "escaladé", label: t("Escaladés", "Escalated") }]} />
          <label className="input sm" style={{ width: 320 }}><Search size={18} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder={t("Acteur, action ou alerte", "Actor, action or alert")} /></label>
        </div>
        {view.length === 0 ? <Empty icon={ScrollText} title={t("Aucune entrée", "No entries")} text={t("Aucune ligne ne correspond à ce filtre.", "No row matches this filter.")} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t("Heure", "Time")}</th><th>{t("Acteur", "Actor")}</th><th>Action</th><th>{t("Cible", "Target")}</th><th>{t("Statut", "Status")}</th></tr></thead>
              <tbody>
                {view.map((e) => (
                  <tr key={e.id}>
                    <td className="num">{e.time}</td>
                    <td><div className="cell-id">{!SYSTEM_ACTORS.includes(e.actor) ? <Avatar name={e.actor} size="sm" tone="brand" /> : <FeaturedIcon icon={ScrollText} tone="gray" />}<b>{e.actor}</b></div></td>
                    <td><span className={/^[a-z_]+$/.test(e.action) ? "mono" : ""}>{e.action}</span></td>
                    <td><Badge tone="gray">{e.target}</Badge></td>
                    <td><Badge tone={TONE[e.status]} dot>{t(e.status, { ok: "ok", "refusé": "refused", "escaladé": "escalated", info: "info" }[e.status])}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="card-foot">
          <button className="btn sm" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("Précédent", "Previous")}</button>
          <div className="pager">{Array.from({ length: pages }, (_, i) => <button key={i} aria-current={page === i + 1} onClick={() => setPage(i + 1)}>{i + 1}</button>)}</div>
          <button className="btn sm" disabled={page === pages} onClick={() => setPage(page + 1)}>{t("Suivant", "Next")}</button>
        </div>
      </Card>
    </Page>
  );
}
