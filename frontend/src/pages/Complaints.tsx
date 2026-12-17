// Customer complaints (réclamations): a customer contests a decision on their file.
// Analyst: records the complaint and completes it. Supervisor: assigns, decides, deletes. Auditor: reads.
// The administrator (IT) never sees customer files.
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MessageSquareWarning, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useAuth } from "../auth";
import { Badge, ButtonGroup, Card, CountUp, Empty, FeaturedIcon, Page, PageHead } from "../components/ui";
import type { Tone } from "../components/ui";
import { useAlerts } from "../live";
import { useApp, logLocal, notifyLocal } from "../state";
import { fmtDate, SEED_COMPLAINTS, useCollection } from "../store";
import type { Complaint, ComplaintStatus } from "../store";
import { ConfirmModal } from "./Admin";

export const STATUS: Record<ComplaintStatus, { fr: string; en: string; tone: Tone }> = {
  nouvelle: { fr: "Nouvelle", en: "New", tone: "blue" },
  en_cours: { fr: "En cours", en: "In progress", tone: "warning" },
  acceptee: { fr: "Acceptée", en: "Upheld", tone: "success" },
  rejetee: { fr: "Rejetée", en: "Rejected", tone: "gray" },
};
const CHANNEL: Record<Complaint["channel"], [string, string]> = { agence: ["Agence", "Branch"], telephone: ["Téléphone", "Phone"], appli: ["Appli client", "Customer app"], courrier: ["Courrier", "Letter"] };

type Draft = Omit<Complaint, "id" | "createdAt" | "updatedAt">;
const EMPTY: Draft = { alertId: "T01", customer: "", channel: "telephone", reason: "", status: "nouvelle", owner: "—", due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) };

function ComplaintForm({ initial, full, onClose, onSave }: { initial: Draft; full: boolean; onClose: () => void; onSave: (d: Draft) => void }) {
  const { t, lang } = useApp();
  const alerts = useAlerts();
  const { directory } = useAuth();
  const owners = directory.filter((c) => c.role === "supervisor" || c.role === "analyst");
  const [d, setD] = useState<Draft>(initial);
  const ok = d.customer.trim().length > 2 && d.reason.trim().length > 5 && d.alertId.length > 0;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD({ ...d, [k]: v });
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.form className="palette modal wide" onClick={(e) => e.stopPropagation()} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...d, customer: d.customer.trim(), reason: d.reason.trim(), resolution: d.resolution?.trim() }); }}>
        <div className="row" style={{ justifyContent: "space-between" }}><h2>{initial.customer ? t("Modifier la réclamation", "Edit complaint") : t("Nouvelle réclamation", "New complaint")}</h2><button type="button" className="btn ghost icon sm" onClick={onClose} aria-label={t("Fermer", "Close")}><X size={18} /></button></div>
        <div className="form-grid" style={{ marginTop: 16 }}>
          <label><span className="auth-label">{t("Client ou demande", "Customer or application")}</span><span className="input"><input value={d.customer} onChange={(e) => set("customer", e.target.value)} placeholder="Client · demande D-48213" autoFocus /></span></label>
          <label><span className="auth-label">{t("Alerte liée", "Linked alert")}</span><span className="input"><input list="rcl-alerts" value={d.alertId} onChange={(e) => set("alertId", e.target.value.trim())} placeholder="T05" /></span><datalist id="rcl-alerts">{alerts.map((a) => <option key={a.case_id} value={a.case_id}>{t("score", "score")} {a.score.toFixed(2)}</option>)}</datalist></label>
          <label><span className="auth-label">{t("Canal", "Channel")}</span><select className="select" value={d.channel} onChange={(e) => set("channel", e.target.value as Draft["channel"])}>{(Object.keys(CHANNEL) as Draft["channel"][]).map((c) => <option key={c} value={c}>{CHANNEL[c][lang === "fr" ? 0 : 1]}</option>)}</select></label>
          <label><span className="auth-label">{t("Échéance", "Due date")}</span><span className="input"><input type="date" value={d.due} onChange={(e) => set("due", e.target.value)} /></span></label>
          <label style={{ gridColumn: "1 / -1" }}><span className="auth-label">{t("Motif de la contestation", "Reason")}</span><textarea className="textarea" rows={3} value={d.reason} onChange={(e) => set("reason", e.target.value)} /></label>
          {full && <>
            <label><span className="auth-label">{t("Statut", "Status")}</span><select className="select" value={d.status} onChange={(e) => set("status", e.target.value as ComplaintStatus)}>{(Object.keys(STATUS) as ComplaintStatus[]).map((s) => <option key={s} value={s}>{STATUS[s][lang]}</option>)}</select></label>
            <label><span className="auth-label">{t("Responsable (reçoit un email)", "Owner (gets an email)")}</span><select className="select" value={d.owner} onChange={(e) => set("owner", e.target.value)}>
              <option value="—">{t("Non attribuée", "Unassigned")}</option>
              {owners.map((o) => <option key={o.id} value={o.name}>{o.name} · {o.role === "supervisor" ? t("superviseur", "supervisor") : t("analyste", "analyst")}</option>)}
              {d.owner && d.owner !== "—" && !owners.some((o) => o.name === d.owner) && <option value={d.owner}>{d.owner}</option>}
            </select></label>
          </>}
          {!full && <p className="t-sm muted" style={{ gridColumn: "1 / -1" }}>{t("Le superviseur reçoit votre réclamation par email, l'attribue et rend la décision. Vous serez prévenue de la réponse.", "The supervisor gets your complaint by email, assigns it and decides. You will be told the answer.")}</p>}
          {full && (d.status === "acceptee" || d.status === "rejetee") && <label style={{ gridColumn: "1 / -1" }}><span className="auth-label">{t("Décision motivée", "Reasoned decision")}</span><textarea className="textarea" rows={2} value={d.resolution ?? ""} onChange={(e) => set("resolution", e.target.value)} /></label>}
        </div>
        <button className="btn primary" style={{ width: "100%", marginTop: 20 }} disabled={!ok}>{t("Enregistrer", "Save")}</button>
      </motion.form>
    </motion.div>
  );
}

export default function Complaints() {
  const { t, lang, toast, me } = useApp();
  const { can, user } = useAuth();
  const edit = can("block");
  const analyst = user?.role === "analyst";
  const mine = (c: Complaint) => c.createdBy === user?.id || c.owner === me.name;
  const { items, create, update, remove } = useCollection<Complaint>("bs-complaints", SEED_COMPLAINTS);
  const [f, setF] = useState<"all" | ComplaintStatus>("all");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Complaint | "new" | null>(null);
  const [del, setDel] = useState<Complaint | null>(null);
  const rows = useMemo(() => items.filter((c) => (f === "all" || c.status === f) && (!q || `${c.id} ${c.customer} ${c.alertId} ${c.reason}`.toLowerCase().includes(q.toLowerCase()))), [items, f, q]);
  const late = items.filter((c) => (c.status === "nouvelle" || c.status === "en_cours") && new Date(c.due) < new Date()).length;

  return (
    <Page>
      <PageHead title={t("Réclamations clients", "Customer complaints")} description={analyst ? t("Un client appelle ou passe en agence pour contester une décision : enregistrez sa réclamation, elle part au superviseur par email. Vous voyez ici vos réclamations et celles qui vous sont attribuées.", "A customer contests a decision: record the complaint, it goes to the supervisor by email. You see your complaints and those assigned to you.") : t("Un client conteste une décision prise sur son dossier. Le superviseur réexamine l'alerte et l'explication, puis motive sa réponse.", "A customer contests a decision on their file. The supervisor re-examines the alert and its explanation, then gives a reasoned answer.")}
        actions={edit || analyst ? <button className="btn primary" onClick={() => setForm("new")}><Plus size={18} />{t("Nouvelle réclamation", "New complaint")}</button> : <Badge tone="warning" dot>{t("Lecture seule", "Read-only")}</Badge>} />
      <div className="grid g-4 mb">
        {[[t("Ouvertes", "Open"), items.filter((c) => c.status === "nouvelle" || c.status === "en_cours").length, "warning"], [t("En retard", "Overdue"), late, "error"], [t("Acceptées", "Upheld"), items.filter((c) => c.status === "acceptee").length, "success"], [t("Rejetées", "Rejected"), items.filter((c) => c.status === "rejetee").length, "gray"]].map(([l, v, tone]) => (
          <Card key={l as string}><div className="metric"><div className="metric-top" style={{ justifyContent: "flex-start", gap: 12 }}><FeaturedIcon icon={MessageSquareWarning} tone={tone as "warning"} /><span className="muted t-sm">{l}</span></div><div className="metric-value"><CountUp value={v as number} /></div></div></Card>
        ))}
      </div>
      <Card>
        <div className="card-head" style={{ alignItems: "center", flexWrap: "wrap" }}>
          <ButtonGroup size="sm" value={f} onChange={setF} options={[{ value: "all", label: t("Toutes", "All") }, ...(Object.keys(STATUS) as ComplaintStatus[]).map((s) => ({ value: s, label: STATUS[s][lang] }))]} />
          <label className="input sm" style={{ width: 300 }}><Search size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Référence, client, alerte", "Reference, customer, alert")} /></label>
        </div>
        {rows.length === 0 ? <Empty icon={MessageSquareWarning} title={t("Aucune réclamation", "No complaints")} text={t("Aucune réclamation ne correspond à ce filtre.", "No complaint matches this filter.")} /> : (
          <div className="table-wrap"><table>
            <thead><tr><th>{t("Référence", "Reference")}</th><th>{t("Client et motif", "Customer and reason")}</th><th>{t("Alerte", "Alert")}</th><th>{t("Canal", "Channel")}</th><th>{t("Statut", "Status")}</th><th>{t("Échéance", "Due")}</th>{(edit || analyst) && <th style={{ textAlign: "right" }}>Actions</th>}</tr></thead>
            <tbody>{rows.map((c) => {
              const overdue = (c.status === "nouvelle" || c.status === "en_cours") && new Date(c.due) < new Date();
              return (
                <tr key={c.id}>
                  <td><b className="mono">{c.id}</b><div className="t-xs muted">{fmtDate(c.createdAt)}</div></td>
                  <td style={{ maxWidth: 380 }}><b>{c.customer}</b><div className="t-sm muted">{c.reason}</div>{c.resolution && <div className="t-xs" style={{ marginTop: 4 }}>↳ {c.resolution}</div>}</td>
                  <td><Badge tone="gray">{c.alertId}</Badge></td>
                  <td>{CHANNEL[c.channel][lang === "fr" ? 0 : 1]}</td>
                  <td>{edit ? (
                    <select className="select sm" value={c.status} aria-label={t("Statut", "Status")} onChange={(e) => {
                      const s = e.target.value as ComplaintStatus; update(c.id, { status: s, owner: c.owner === "—" || !c.owner ? me.name : c.owner });
                      logLocal({ action: t(`réclamation : ${STATUS[s].fr.toLowerCase()}`, `complaint: ${STATUS[s].en.toLowerCase()}`), target: c.id, status: "ok" });
                    }}>{(Object.keys(STATUS) as ComplaintStatus[]).map((s) => <option key={s} value={s}>{STATUS[s][lang]}</option>)}</select>
                  ) : <Badge tone={STATUS[c.status].tone} dot>{STATUS[c.status][lang]}</Badge>}<div className="t-xs muted">{c.owner}</div></td>
                  <td className="num">{c.due}{overdue && <div><Badge tone="error">{t("en retard", "overdue")}</Badge></div>}</td>
                  {(edit || analyst) && <td><div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                    {(edit || mine(c)) && <button className="btn ghost sm" onClick={() => setForm(c)} title={t("Modifier", "Edit")}><Pencil size={16} /></button>}
                    {edit && <button className="btn ghost sm" onClick={() => setDel(c)} title={t("Supprimer", "Delete")}><Trash2 size={16} color="var(--error-500)" /></button>}
                  </div></td>}
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>
      <AnimatePresence>{form && <ComplaintForm full={edit} initial={form === "new" ? EMPTY : form} onClose={() => setForm(null)} onSave={(d) => {
        if (form === "new") {
          const row = create(d, "RCL");
          notifyLocal({ title: t(`Nouvelle réclamation ${row.id}`, `New complaint ${row.id}`), body: d.customer, en: { title: `New complaint ${row.id}`, body: d.customer }, to: "/reclamations", tone: "warning", roles: ["supervisor", "auditor"] });
          logLocal({ action: t("réclamation créée", "complaint created"), target: row.id, status: "ok" });
        } else { update(form.id, d); logLocal({ action: t("réclamation modifiée", "complaint updated"), target: form.id, status: "ok" }); }
        toast({ tone: "success", title: t("Réclamation enregistrée", "Complaint saved") }); setForm(null);
      }} />}</AnimatePresence>
      <AnimatePresence>{del && <ConfirmModal title={t(`Supprimer ${del.id} ?`, `Delete ${del.id}?`)} text={t("La réclamation est retirée de la liste. L'action reste tracée dans le journal d'audit.", "The complaint is removed from the list. The action stays in the audit log.")} confirm={t("Supprimer", "Delete")}
        onConfirm={() => { remove(del.id); logLocal({ action: t("réclamation supprimée", "complaint deleted"), target: del.id, status: "ok" }); toast({ tone: "success", title: t("Réclamation supprimée", "Complaint deleted") }); }} onClose={() => setDel(null)} />}</AnimatePresence>
    </Page>
  );
}
