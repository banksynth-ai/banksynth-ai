// Escalations: the analyst sends a case up, the supervisor confirms the block or releases it.
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Ban, CheckCircle2, ExternalLink, ShieldAlert, Trash2, X } from "lucide-react";
import { useAuth } from "../auth";
import { Avatar, Badge, ButtonGroup, Card, Empty, Page, PageHead } from "../components/ui";
import type { Tone } from "../components/ui";
import { useApp, logLocal, notifyLocal } from "../state";
import { fmtDate, SEED_ESCALATIONS, useCollection } from "../store";
import type { Escalation } from "../store";

const ST: Record<Escalation["status"], { fr: string; en: string; tone: Tone }> = {
  ouverte: { fr: "À valider", en: "To review", tone: "warning" },
  bloque: { fr: "Blocage confirmé", en: "Block confirmed", tone: "error" },
  leve: { fr: "Levée, compte légitime", en: "Released, legitimate", tone: "success" },
};

function Decide({ e, kind, onClose }: { e: Escalation; kind: "bloque" | "leve"; onClose: () => void }) {
  const { t, me, toast } = useApp();
  const { update } = useCollection<Escalation>("bs-escalations", SEED_ESCALATIONS);
  const [c, setC] = useState("");
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.form className="palette modal" onClick={(x) => x.stopPropagation()} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        onSubmit={(x) => {
          x.preventDefault();
          update(e.id, { status: kind, decidedBy: me.name, comment: c.trim() });
          logLocal({ action: kind === "bloque" ? t("blocage du compte validé", "account block signed off") : t("escalade levée", "escalation released"), target: e.alertId, status: "ok" });
          notifyLocal({ title: t(`Escalade ${e.alertId} traitée`, `Escalation ${e.alertId} handled`), body: `${ST[kind].fr} · ${me.name}`, en: { title: `Escalation ${e.alertId} handled`, body: `${ST[kind].en} · ${me.name}` }, to: "/escalades", tone: kind === "bloque" ? "error" : "success", roles: ["analyst", "auditor"] });
          toast({ tone: kind === "bloque" ? "error" : "success", title: t(ST[kind].fr, ST[kind].en) });
          onClose();
        }}>
        <div className="row" style={{ justifyContent: "space-between" }}><h2>{kind === "bloque" ? t("Confirmer le blocage", "Confirm the block") : t("Lever l'escalade", "Release the escalation")}</h2><button type="button" className="btn ghost icon sm" onClick={onClose} aria-label={t("Fermer", "Close")}><X size={18} /></button></div>
        <p className="muted t-sm" style={{ margin: "8px 0 16px" }}>{t(`Alerte ${e.alertId}, escaladée par ${e.from}. Votre décision est signée et horodatée.`, `Alert ${e.alertId}, escalated by ${e.from}. Your decision is signed and timestamped.`)}</p>
        <label><span className="auth-label">{t("Motif (obligatoire)", "Reason (required)")}</span><textarea className="textarea" rows={3} value={c} onChange={(x) => setC(x.target.value)} autoFocus /></label>
        <button className={`btn ${kind === "bloque" ? "danger" : "success"}`} style={{ width: "100%", marginTop: 16 }} disabled={c.trim().length < 5}>{kind === "bloque" ? t("Bloquer le compte", "Block the account") : t("Lever et classer légitime", "Release as legitimate")}</button>
      </motion.form>
    </motion.div>
  );
}

export default function Escalations() {
  const { t, lang, me, toast } = useApp();
  const { can } = useAuth();
  const go = useNavigate();
  const { items, remove } = useCollection<Escalation>("bs-escalations", SEED_ESCALATIONS);
  const [f, setF] = useState<"all" | Escalation["status"]>("ouverte");
  const [act, setAct] = useState<{ e: Escalation; kind: "bloque" | "leve" } | null>(null);
  const supervisor = can("block");
  // Analysts follow their own escalations; supervisors and auditors see all of them.
  const mine = useMemo(() => (can("view_all_audit") ? items : items.filter((e) => e.from === me.name)), [items, can, me.name]);
  const rows = mine.filter((e) => f === "all" || e.status === f);

  return (
    <Page>
      <PageHead title={t("Escalades", "Escalations")} description={supervisor ? t("Les cas que les analystes vous transmettent. Vous seul pouvez valider le blocage d'un compte.", "Cases analysts send you. Only you can sign off an account block.") : t("Le suivi des cas transmis au superviseur.", "Tracking of cases sent to the supervisor.")}
        actions={!supervisor && <Badge tone="warning" dot>{t("Suivi", "Tracking")}</Badge>} />
      <Card>
        <div className="card-head" style={{ alignItems: "center" }}>
          <ButtonGroup size="sm" value={f} onChange={setF} options={[{ value: "ouverte", label: `${t("À valider", "To review")} (${mine.filter((e) => e.status === "ouverte").length})` }, { value: "bloque", label: t("Bloqués", "Blocked") }, { value: "leve", label: t("Levés", "Released") }, { value: "all", label: t("Toutes", "All") }]} />
        </div>
        {rows.length === 0 ? <Empty icon={ShieldAlert} title={t("Rien à traiter", "Nothing to review")} text={t("Les escalades envoyées depuis la page Alertes arrivent ici.", "Escalations sent from the Alerts page land here.")} /> : (
          <ul className="esc-list">
            {rows.map((e) => (
              <li key={e.id}>
                <div className="esc-main">
                  <div className="row" style={{ gap: 8 }}><b className="mono">{e.alertId}</b><Badge tone={ST[e.status].tone} dot>{ST[e.status][lang]}</Badge><span className="t-xs muted">{e.id} · {fmtDate(e.createdAt)}</span></div>
                  <p>{e.reason}</p>
                  <div className="row t-sm muted" style={{ gap: 8 }}><Avatar name={e.from} size="sm" tone="brand" />{t("Escaladé par", "Escalated by")} {e.from}{e.decidedBy && <> · {t("décidé par", "decided by")} <b>{e.decidedBy}</b></>}</div>
                  {e.comment && <p className="t-sm esc-comment">« {e.comment} »</p>}
                </div>
                <div className="esc-actions">
                  <button className="btn sm" onClick={() => go(`/alertes?id=${e.alertId}`)}><ExternalLink size={16} />{t("Ouvrir l'alerte", "Open the alert")}</button>
                  {supervisor && e.status === "ouverte" && <>
                    <button className="btn sm danger" onClick={() => setAct({ e, kind: "bloque" })}><Ban size={16} />{t("Bloquer", "Block")}</button>
                    <button className="btn sm success" onClick={() => setAct({ e, kind: "leve" })}><CheckCircle2 size={16} />{t("Lever", "Release")}</button>
                  </>}
                  {(supervisor || (e.from === me.name && e.status === "ouverte")) && <button className="btn ghost sm" title={t("Supprimer", "Delete")} onClick={() => { remove(e.id); logLocal({ action: t("escalade supprimée", "escalation deleted"), target: e.alertId, status: "info" }); toast({ tone: "success", title: t("Escalade supprimée", "Escalation deleted") }); }}><Trash2 size={16} /></button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <AnimatePresence>{act && <Decide e={act.e} kind={act.kind} onClose={() => setAct(null)} />}</AnimatePresence>
    </Page>
  );
}
