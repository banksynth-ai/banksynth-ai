// Notes on an alert: everyone who can act on alerts can add, edit and delete their own notes.
import { useState } from "react";
import { Check, Pencil, StickyNote, Trash2, X } from "lucide-react";
import { useAuth } from "../auth";
import { useApp, logLocal } from "../state";
import { fmtDate, SEED_NOTES, useCollection } from "../store";
import type { Note } from "../store";
import { Avatar, Card } from "./ui";

export default function AlertNotes({ alertId }: { alertId: string }) {
  const { t, me } = useApp();
  const { can, users } = useAuth();
  const { items, create, update, remove } = useCollection<Note>("bs-notes", SEED_NOTES);
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const notes = items.filter((n) => n.alertId === alertId);
  const writable = can("decide");
  const photo = (name: string) => users.find((u) => u.name === name)?.photo;

  return (
    <Card title={t("Notes du dossier", "Case notes")} description={t("Visibles par l'équipe, tracées dans le journal d'audit.", "Visible to the team, logged in the audit trail.")}>
      <div className="card-body" style={{ paddingTop: 0 }}>
        {notes.length === 0 && <p className="muted t-sm" style={{ display: "flex", gap: 8, alignItems: "center" }}><StickyNote size={16} />{t("Aucune note pour cette alerte.", "No note for this alert.")}</p>}
        <ul className="notes">
          {notes.map((n) => (
            <li key={n.id}>
              <Avatar name={n.author} size="sm" tone="brand" src={photo(n.author)} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="t-xs muted"><b style={{ color: "var(--text)" }}>{n.author}</b> · {fmtDate(n.createdAt)}{n.updatedAt && ` · ${t("modifiée", "edited")}`}</div>
                {edit?.id === n.id ? (
                  <div className="row" style={{ marginTop: 6 }}>
                    <label className="input sm" style={{ flex: 1 }}><input value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} autoFocus /></label>
                    <button className="btn sm primary" onClick={() => { update(n.id, { text: edit.text.trim() }); logLocal({ action: t("note modifiée", "note edited"), target: alertId, status: "info" }); setEdit(null); }} disabled={!edit.text.trim()} aria-label={t("Enregistrer", "Save")}><Check size={16} /></button>
                    <button className="btn sm ghost" onClick={() => setEdit(null)} aria-label={t("Annuler", "Cancel")}><X size={16} /></button>
                  </div>
                ) : <p className="t-sm">{n.text}</p>}
              </div>
              {n.author === me.name && edit?.id !== n.id && (
                <div className="row" style={{ gap: 2 }}>
                  <button className="btn ghost sm" onClick={() => setEdit({ id: n.id, text: n.text })} title={t("Modifier", "Edit")}><Pencil size={14} /></button>
                  <button className="btn ghost sm" onClick={() => { remove(n.id); logLocal({ action: t("note supprimée", "note deleted"), target: alertId, status: "info" }); }} title={t("Supprimer", "Delete")}><Trash2 size={14} /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {writable && (
          <form className="row" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; create({ alertId, author: me.name, text: text.trim() }, "N"); logLocal({ action: t("note ajoutée", "note added"), target: alertId, status: "ok" }); setText(""); }}>
            <label className="input sm" style={{ flex: 1 }}><StickyNote size={16} /><input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Ajouter une note (pièces demandées, appel client…)", "Add a note (documents requested, customer call…)")} /></label>
            <button className="btn sm primary" disabled={!text.trim()}>{t("Ajouter", "Add")}</button>
          </form>
        )}
      </div>
    </Card>
  );
}
