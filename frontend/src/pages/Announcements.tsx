// Announcements: the administrator publishes notices that every role sees on its dashboard. Full CRUD.
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Megaphone, Pencil, Pin, Plus, Trash2, X } from "lucide-react";
import { Badge, Card, Empty, Page, PageHead } from "../components/ui";
import type { Tone } from "../components/ui";
import { useApp, logLocal, notifyLocal } from "../state";
import { fmtDate, SEED_ANNOUNCEMENTS, useCollection } from "../store";
import type { Announcement } from "../store";
import { ConfirmModal } from "./Admin";

export const LEVEL: Record<Announcement["level"], { fr: string; en: string; tone: Tone }> = {
  info: { fr: "Information", en: "Information", tone: "blue" },
  maintenance: { fr: "Maintenance", en: "Maintenance", tone: "warning" },
  urgent: { fr: "Urgent", en: "Urgent", tone: "error" },
};
type Draft = Pick<Announcement, "title" | "body" | "level" | "pinned">;

function Form({ initial, onClose, onSave }: { initial: Draft; onClose: () => void; onSave: (d: Draft) => void }) {
  const { t, lang } = useApp();
  const [d, setD] = useState(initial);
  const ok = d.title.trim().length > 3 && d.body.trim().length > 5;
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.form className="palette modal wide" onClick={(e) => e.stopPropagation()} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...d, title: d.title.trim(), body: d.body.trim() }); }}>
        <div className="row" style={{ justifyContent: "space-between" }}><h2>{initial.title ? t("Modifier l'annonce", "Edit announcement") : t("Nouvelle annonce", "New announcement")}</h2><button type="button" className="btn ghost icon sm" onClick={onClose} aria-label={t("Fermer", "Close")}><X size={18} /></button></div>
        <div className="form-grid" style={{ marginTop: 16 }}>
          <label style={{ gridColumn: "1 / -1" }}><span className="auth-label">{t("Titre", "Title")}</span><span className="input"><input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} autoFocus /></span></label>
          <label style={{ gridColumn: "1 / -1" }}><span className="auth-label">{t("Message", "Message")}</span><textarea className="textarea" rows={4} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} /></label>
          <label><span className="auth-label">{t("Niveau", "Level")}</span><select className="select" value={d.level} onChange={(e) => setD({ ...d, level: e.target.value as Draft["level"] })}>{(Object.keys(LEVEL) as Draft["level"][]).map((l) => <option key={l} value={l}>{LEVEL[l][lang]}</option>)}</select></label>
          <label className="check-row"><input type="checkbox" checked={d.pinned} onChange={(e) => setD({ ...d, pinned: e.target.checked })} />{t("Épingler en haut du tableau de bord", "Pin on top of the dashboard")}</label>
        </div>
        <button className="btn primary" style={{ width: "100%", marginTop: 20 }} disabled={!ok}>{t("Enregistrer", "Save")}</button>
      </motion.form>
    </motion.div>
  );
}

export default function Announcements() {
  const { t, lang, me, toast } = useApp();
  const { items, create, update, remove } = useCollection<Announcement>("bs-announcements", SEED_ANNOUNCEMENTS);
  const [form, setForm] = useState<Announcement | "new" | null>(null);
  const [del, setDel] = useState<Announcement | null>(null);
  return (
    <Page>
      <PageHead title={t("Annonces", "Announcements")} description={t("Messages publiés à toute l'équipe : maintenance, changements de seuil, consignes. Les annonces épinglées apparaissent sur chaque tableau de bord.", "Messages to the whole team: maintenance, threshold changes, instructions. Pinned ones show on every dashboard.")}
        actions={<button className="btn primary" onClick={() => setForm("new")}><Plus size={18} />{t("Nouvelle annonce", "New announcement")}</button>} />
      {items.length === 0 ? <Card><Empty icon={Megaphone} title={t("Aucune annonce", "No announcements")} text={t("Publiez la première.", "Publish the first one.")} /></Card> : (
        <div className="ann-grid">
          {items.map((a) => (
            <Card key={a.id}>
              <div className="card-body">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <div className="row" style={{ gap: 8 }}><Badge tone={LEVEL[a.level].tone} dot>{LEVEL[a.level][lang]}</Badge>{a.pinned && <Badge tone="brand"><Pin size={12} />{t("Épinglée", "Pinned")}</Badge>}</div>
                  <div className="row" style={{ gap: 2 }}>
                    <button className="btn ghost sm" onClick={() => update(a.id, { pinned: !a.pinned })} title={a.pinned ? t("Désépingler", "Unpin") : t("Épingler", "Pin")}><Pin size={16} /></button>
                    <button className="btn ghost sm" onClick={() => setForm(a)} title={t("Modifier", "Edit")}><Pencil size={16} /></button>
                    <button className="btn ghost sm" onClick={() => setDel(a)} title={t("Supprimer", "Delete")}><Trash2 size={16} color="var(--error-500)" /></button>
                  </div>
                </div>
                <h3 style={{ margin: "14px 0 6px" }}>{a.title}</h3>
                <p className="muted">{a.body}</p>
                <p className="t-xs muted" style={{ marginTop: 14 }}>{a.author} · {fmtDate(a.createdAt)}{a.updatedAt && ` · ${t("modifiée", "edited")} ${fmtDate(a.updatedAt)}`}</p>
              </div>
            </Card>
          ))}
        </div>
      )}
      <AnimatePresence>{form && <Form initial={form === "new" ? { title: "", body: "", level: "info", pinned: false } : form} onClose={() => setForm(null)} onSave={(d) => {
        if (form === "new") {
          const row = create({ ...d, author: me.name }, "ANN");
          notifyLocal({ title: d.title, body: d.body.slice(0, 90), en: { title: d.title, body: d.body.slice(0, 90) }, to: "/dashboard", tone: d.level === "urgent" ? "error" : d.level === "maintenance" ? "warning" : "brand" });
          logLocal({ action: t("annonce publiée", "announcement published"), target: row.id, status: "ok" });
        } else { update(form.id, d); logLocal({ action: t("annonce modifiée", "announcement edited"), target: form.id, status: "ok" }); }
        toast({ tone: "success", title: t("Annonce enregistrée", "Announcement saved") }); setForm(null);
      }} />}</AnimatePresence>
      <AnimatePresence>{del && <ConfirmModal title={t("Supprimer l'annonce ?", "Delete the announcement?")} text={del.title} confirm={t("Supprimer", "Delete")} onConfirm={() => { remove(del.id); logLocal({ action: t("annonce supprimée", "announcement deleted"), target: del.id, status: "ok" }); toast({ tone: "success", title: t("Annonce supprimée", "Announcement deleted") }); }} onClose={() => setDel(null)} />}</AnimatePresence>
    </Page>
  );
}
