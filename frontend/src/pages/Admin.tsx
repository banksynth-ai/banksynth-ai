// Administration: accounts, password-reset requests, sign-in history and the permission matrix.
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, History, KeyRound, Lock, LockOpen, Mail, Pencil, Search, ShieldCheck, Trash2, TriangleAlert, UserMinus, UserPlus, Users, X } from "lucide-react";
import { ACTIONS, DEFAULT_POLICY, getPolicy, PAGES, ROLES, savePolicy, useAuth } from "../auth";
import type { Policy } from "../auth";
import type { Action, Page as PageKey, Role, User } from "../auth";
import { Avatar, Badge, ButtonGroup, Card, CountUp, Empty, FeaturedIcon, Page, PageHead } from "../components/ui";
import type { Tone } from "../components/ui";
import { useApp, logLocal } from "../state";

const STATUS: Record<User["status"], { fr: string; en: string; tone: Tone }> = {
  active: { fr: "Actif", en: "Active", tone: "success" },
  locked: { fr: "Verrouillé", en: "Locked", tone: "error" },
  disabled: { fr: "Désactivé", en: "Disabled", tone: "gray" },
};
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/** Result of a reset or of a new account. Demo: temporary password. API: email sent, or the link when SMTP is off. */
function TempPasswordModal({ who, email, pw, invite, onClose }: { who: string; email: string; pw: string; invite?: boolean; onClose: () => void }) {
  const { t } = useApp();
  const { mode } = useAuth();
  const [copied, setCopied] = useState(false);
  // En mode API sans SMTP, le serveur renvoie le mot de passe temporaire : l'admin le transmet lui-même.
  const sent = mode === "api" && !pw;
  const link = mode === "api" && pw.startsWith("http");
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="palette modal" onClick={(e) => e.stopPropagation()} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} role="dialog" aria-modal="true">
        <FeaturedIcon icon={sent ? Mail : KeyRound} tone={link ? "warning" : "success"} size="lg" />
        <h2 style={{ margin: "16px 0 4px" }}>{sent ? t("Email envoyé", "Email sent") : link ? t("SMTP non configuré : lien à transmettre", "SMTP not set up: link to pass on") : t("Mot de passe temporaire", "Temporary password")}</h2>
        <p className="muted t-sm">{sent
          ? (invite ? t(`${who} a reçu à ${email} un email avec ses identifiants, son rôle et un mot de passe temporaire. Il devra le changer à sa première connexion.`, `${who} received at ${email} an email with the login, role and a temporary password. It must be changed at first sign-in.`)
            : t(`${who} a reçu un lien de réinitialisation à ${email}, valable 30 minutes. Aucun mot de passe ne circule en clair.`, `${who} received a reset link at ${email}, valid for 30 minutes. No password travels in clear.`))
          : link ? t(`L'email n'est pas parti car le serveur d'envoi n'est pas réglé (fichier .env). Transmettez ce lien à ${who} par un canal interne.`, `The email was not sent because SMTP is not set up (.env file). Give this link to ${who} through an internal channel.`)
          : t(`Transmettez-le à ${who} par un canal interne. Il devra le changer à la prochaine connexion. Il ne sera plus affiché.`, `Give it to ${who} through an internal channel. They must change it at next sign-in. It will not be shown again.`)}</p>
        {!sent && <div className="temp-pw"><code style={link ? { fontSize: 12, wordBreak: "break-all" } : undefined}>{pw}</code>
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(pw).catch(() => undefined); setCopied(true); }}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? t("Copié", "Copied") : t("Copier", "Copy")}</button>
        </div>}
        <button className="btn primary" style={{ width: "100%", marginTop: 16 }} onClick={onClose}>{t("Terminé", "Done")}</button>
      </motion.div>
    </motion.div>
  );
}

function AddUserModal({ onClose, onDone }: { onClose: () => void; onDone: (name: string, email: string, pw: string) => void }) {
  const { t, lang } = useApp();
  const { addUser, users, mode } = useAuth();
  const [f, setF] = useState({ name: "", email: "", role: "analyst" as Role, team: "Anti-fraude · ouverture de compte" });
  const dup = users.some((u) => u.email === f.email.trim().toLowerCase());
  const ok = f.name.trim().length > 1 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email) && !dup;
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.form className="palette modal" onClick={(e) => e.stopPropagation()} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        onSubmit={async (e) => { e.preventDefault(); if (!ok) return; try { const pw = await addUser({ ...f, name: f.name.trim() }); onDone(f.name.trim(), f.email.trim().toLowerCase(), pw); } catch { /* toast shown by the API layer */ } }}>
        <div className="row" style={{ justifyContent: "space-between" }}><h2>{t("Nouvel utilisateur", "New user")}</h2><button type="button" className="btn ghost icon sm" onClick={onClose} aria-label={t("Fermer", "Close")}><X size={18} /></button></div>
        <p className="muted t-sm" style={{ marginBottom: 16 }}>{mode === "api" ? t("La personne reçoit un email avec ses identifiants, son rôle et un mot de passe temporaire, à changer dès la première connexion.", "The person gets an email with the login, role and a temporary password, to change at first sign-in.") : t("Le compte reçoit un mot de passe temporaire à changer dès la première connexion.", "The account gets a temporary password to change at first sign-in.")}</p>
        <div className="form-grid">
          <label><span className="auth-label">{t("Nom complet", "Full name")}</span><span className="input"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required autoFocus /></span></label>
          <label><span className="auth-label">Email</span><span className={`input ${dup ? "invalid" : ""}`}><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></span>{dup && <small className="field-error">{t("Adresse déjà utilisée", "Address already used")}</small>}</label>
          <label><span className="auth-label">{t("Rôle", "Role")}</span>
            <select className="select" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{(Object.keys(ROLES) as Role[]).map((r) => <option key={r} value={r}>{ROLES[r][lang]}</option>)}</select></label>
          <label><span className="auth-label">{t("Équipe", "Team")}</span><span className="input"><input value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })} /></span></label>
        </div>
        <button className="btn primary" style={{ width: "100%", marginTop: 20 }} disabled={!ok}><UserPlus size={18} />{t("Créer le compte", "Create the account")}</button>
      </motion.form>
    </motion.div>
  );
}

function EditUserModal({ u, onClose }: { u: User; onClose: () => void }) {
  const { t, lang, toast } = useApp();
  const { updateUser, users, user: me } = useAuth();
  const [f, setF] = useState({ name: u.name, email: u.email, team: u.team, role: u.role, phone: u.phone ?? "" });
  const dup = users.some((x) => x.id !== u.id && x.email === f.email.trim().toLowerCase());
  const ok = f.name.trim().length > 1 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email) && !dup;
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.form className="palette modal" onClick={(e) => e.stopPropagation()} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        onSubmit={(e) => { e.preventDefault(); if (!ok) return; updateUser(u.id, { ...f, name: f.name.trim(), team: f.team.trim(), phone: f.phone.trim() }); logLocal({ action: t("utilisateur modifié", "user updated"), target: f.email, status: "ok" }); toast({ tone: "success", title: t("Utilisateur mis à jour", "User updated"), body: f.name }); onClose(); }}>
        <div className="row" style={{ justifyContent: "space-between" }}><h2>{t("Modifier l'utilisateur", "Edit user")}</h2><button type="button" className="btn ghost icon sm" onClick={onClose} aria-label={t("Fermer", "Close")}><X size={18} /></button></div>
        <div className="form-grid" style={{ marginTop: 16 }}>
          <label><span className="auth-label">{t("Nom complet", "Full name")}</span><span className="input"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></span></label>
          <label><span className="auth-label">Email</span><span className={`input ${dup ? "invalid" : ""}`}><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></span>{dup && <small className="field-error">{t("Adresse déjà utilisée", "Address already used")}</small>}</label>
          <label><span className="auth-label">{t("Rôle", "Role")}</span>
            <select className="select" value={f.role} disabled={u.id === me?.id} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{(Object.keys(ROLES) as Role[]).map((r) => <option key={r} value={r}>{ROLES[r][lang]}</option>)}</select></label>
          <label><span className="auth-label">{t("Téléphone", "Phone")}</span><span className="input"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></span></label>
          <label style={{ gridColumn: "1 / -1" }}><span className="auth-label">{t("Équipe", "Team")}</span><span className="input"><input value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })} /></span></label>
        </div>
        <button className="btn primary" style={{ width: "100%", marginTop: 20 }} disabled={!ok}>{t("Enregistrer", "Save")}</button>
      </motion.form>
    </motion.div>
  );
}

export function ConfirmModal({ title, text, confirm, onConfirm, onClose }: { title: string; text: string; confirm: string; onConfirm: () => void; onClose: () => void }) {
  const { t } = useApp();
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="palette modal" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <FeaturedIcon icon={Trash2} tone="error" size="lg" />
        <h2 style={{ margin: "16px 0 4px" }}>{title}</h2>
        <p className="muted t-sm">{text}</p>
        <div className="row" style={{ marginTop: 20, justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>{t("Annuler", "Cancel")}</button>
          <button className="btn danger" onClick={() => { onConfirm(); onClose(); }}>{confirm}</button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export default function Admin() {
  const { t, lang, toast } = useApp();
  const { users, requests, history, user: me, resetPassword, setStatus, setRole, deleteUser, mode } = useAuth();
  const [editing, setEditing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as "users" | "demandes" | "connexions" | "emails" | "droits" | "securite") || "users";
  const [q, setQ] = useState("");
  const [temp, setTemp] = useState<{ who: string; email: string; pw: string; invite?: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const pending = requests.filter((r) => r.status === "pending");
  const rows = useMemo(() => users.filter((u) => !q || `${u.name} ${u.email} ${ROLES[u.role][lang]} ${u.team}`.toLowerCase().includes(q.toLowerCase())), [users, q, lang]);
  const since24h = history.filter((h) => Date.now() - new Date(h.at).getTime() < 86_400_000);

  const doReset = async (u: User) => {
    try {
      const pw = await resetPassword(u.id);
      logLocal({ action: t("mot de passe réinitialisé", "password reset"), target: u.email, status: "ok" });
      setTemp({ who: u.name, email: u.email, pw });
    } catch { /* toast shown by the API layer */ }
  };
  const doStatus = (u: User, s: User["status"]) => {
    setStatus(u.id, s);
    logLocal({ action: s === "active" ? t("compte réactivé", "account re-enabled") : s === "disabled" ? t("compte désactivé", "account disabled") : t("compte verrouillé", "account locked"), target: u.email, status: "ok" });
    toast({ tone: s === "active" ? "success" : "warning", title: `${u.name} : ${STATUS[s][lang].toLowerCase()}` });
  };

  return (
    <Page>
      <PageHead title={t("Administration", "Administration")} description={t("Comptes, rôles et sécurité d'accès. L'administrateur gère la plateforme mais ne prend aucune décision sur les alertes.", "Accounts, roles and access security. The administrator runs the platform but never decides on alerts.")}
        actions={<button className="btn primary" onClick={() => setAdding(true)}><UserPlus size={18} />{t("Ajouter un utilisateur", "Add a user")}</button>} />
      {mode === "demo" && <div className="auth-alert warning" style={{ marginBottom: 16 }}><TriangleAlert size={18} />{t("Version démo sans serveur : les comptes restent dans ce navigateur et aucun email ne part (mot de passe temporaire affiché à l'écran). Pour les vrais emails, lancez lancer_app.bat.", "Serverless demo: accounts stay in this browser and no email is sent. For real emails, run lancer_app.bat.")}</div>}

      <div className="grid g-4 mb">
        {[
          { label: t("Comptes actifs", "Active accounts"), v: users.filter((u) => u.status === "active").length, icon: Users, tone: "brand" as const },
          { label: t("Comptes verrouillés", "Locked accounts"), v: users.filter((u) => u.status === "locked").length, icon: Lock, tone: "error" as const },
          { label: t("Demandes en attente", "Pending requests"), v: pending.length, icon: KeyRound, tone: "warning" as const },
          { label: t("Connexions (24 h)", "Sign-ins (24 h)"), v: since24h.filter((h) => h.ok).length, icon: History, tone: "success" as const },
        ].map((m) => (
          <Card key={m.label}><div className="metric"><div className="metric-top" style={{ justifyContent: "flex-start", gap: 12 }}><FeaturedIcon icon={m.icon} tone={m.tone} /><span className="muted t-sm">{m.label}</span></div><div className="metric-value"><CountUp value={m.v} /></div></div></Card>
        ))}
      </div>

      <Card>
        <div className="card-head" style={{ alignItems: "center", flexWrap: "wrap" }}>
          <ButtonGroup size="sm" value={tab} onChange={(v) => setParams({ tab: v })} options={[
            { value: "users", label: t("Utilisateurs", "Users") },
            { value: "demandes", label: `${t("Demandes", "Requests")}${pending.length ? ` (${pending.length})` : ""}` },
            { value: "connexions", label: t("Connexions", "Sign-ins") },
            ...(mode === "api" ? [{ value: "emails" as const, label: t("Emails envoyés", "Sent emails") }] : []),
            { value: "droits", label: t("Matrice des droits", "Permission matrix") },
            { value: "securite", label: t("Sécurité", "Security") },
          ]} />
          {tab === "users" && <label className="input sm" style={{ width: 300 }}><Search size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Nom, email, rôle", "Name, email, role")} /></label>}
        </div>

        {tab === "users" && (
          <div className="table-wrap"><table>
            <thead><tr><th>{t("Utilisateur", "User")}</th><th>{t("Rôle", "Role")}</th><th>{t("Statut", "Status")}</th><th>{t("Dernière connexion", "Last sign-in")}</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
            <tbody>{rows.map((u) => (
              <tr key={u.id}>
                <td><div className="cell-id"><Avatar name={u.name} size="sm" tone="brand" src={u.photo} /><div><b>{u.name}</b>{u.id === me?.id && <Badge tone="brand">{t("vous", "you")}</Badge>}<div className="t-xs muted">{u.email} · {u.team}</div></div></div></td>
                <td>
                  <select className="select sm" value={u.role} disabled={u.id === me?.id} aria-label={t("Rôle", "Role")}
                    onChange={(e) => { setRole(u.id, e.target.value as Role); logLocal({ action: t(`rôle changé en ${ROLES[e.target.value as Role].fr}`, `role changed to ${ROLES[e.target.value as Role].en}`), target: u.email, status: "ok" }); }}>
                    {(Object.keys(ROLES) as Role[]).map((r) => <option key={r} value={r}>{ROLES[r][lang]}</option>)}
                  </select>
                </td>
                <td><Badge tone={STATUS[u.status].tone} dot>{STATUS[u.status][lang]}</Badge>{u.mustChange && <span className="t-xs muted" style={{ display: "block" }}>{t("mdp temporaire", "temp. password")}</span>}</td>
                <td className="num">{fmt(u.lastLogin)}</td>
                <td><div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                  <button className="btn ghost sm" onClick={() => setEditing(u)} title={t("Modifier", "Edit")}><Pencil size={16} /></button>
                  <button className="btn ghost sm" onClick={() => doReset(u)} title={t("Réinitialiser le mot de passe", "Reset password")}><KeyRound size={16} /></button>
                  {u.status === "locked" && <button className="btn ghost sm" onClick={() => doStatus(u, "active")} title={t("Débloquer", "Unlock")}><LockOpen size={16} /></button>}
                  {u.id !== me?.id && (u.status === "disabled"
                    ? <button className="btn ghost sm" onClick={() => doStatus(u, "active")} title={t("Réactiver", "Re-enable")}><ShieldCheck size={16} /></button>
                    : <button className="btn ghost sm" onClick={() => doStatus(u, "disabled")} title={t("Désactiver", "Disable")}><UserMinus size={16} /></button>)}
                  {u.id !== me?.id && <button className="btn ghost sm" onClick={() => setDeleting(u)} title={t("Supprimer", "Delete")}><Trash2 size={16} color="var(--error-500)" /></button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}

        {tab === "demandes" && (requests.length === 0
          ? <Empty icon={KeyRound} title={t("Aucune demande", "No requests")} text={t("Les demandes « mot de passe oublié » arrivent ici.", "« Forgot password » requests land here.")} />
          : <div className="table-wrap"><table>
            <thead><tr><th>{t("Reçue", "Received")}</th><th>Email</th><th>{t("Statut", "Status")}</th><th style={{ textAlign: "right" }}>Action</th></tr></thead>
            <tbody>{requests.map((r) => {
              const u = users.find((x) => x.id === r.userId);
              return (
                <tr key={r.id}>
                  <td className="num">{fmt(r.at)}</td><td>{r.email}</td>
                  <td>{r.status === "pending" ? <Badge tone="warning" dot>{t("En attente", "Pending")}</Badge> : r.status === "done" ? <Badge tone="success" dot>{t("Traitée", "Done")}</Badge> : <Badge tone="gray">{t("Adresse inconnue", "Unknown address")}</Badge>}</td>
                  <td style={{ textAlign: "right" }}>{r.status === "pending" && u && <button className="btn sm primary" onClick={() => doReset(u)}><KeyRound size={16} />{t("Réinitialiser", "Reset")}</button>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>)}

        {tab === "connexions" && (history.length === 0
          ? <Empty icon={History} title={t("Aucune connexion", "No sign-ins")} text={t("L'historique des connexions s'affichera ici.", "Sign-in history will show here.")} />
          : <div className="table-wrap"><table>
            <thead><tr><th>{t("Date", "Date")}</th><th>Email</th><th>{t("Résultat", "Result")}</th></tr></thead>
            <tbody>{history.slice(0, 50).map((h) => (
              <tr key={h.id}><td className="num">{fmt(h.at)}</td><td>{h.email}</td>
                <td>{h.ok ? <Badge tone="success" dot>{t("Réussie", "Success")}</Badge> : <Badge tone="error" dot>{({ unknown: t("compte inconnu", "unknown account"), bad_password: t("mauvais mot de passe", "wrong password"), locked: t("compte verrouillé", "account locked"), locked_now: t("verrouillage (3e échec)", "locked (3rd failure)"), disabled: t("compte désactivé", "account disabled") } as Record<string, string>)[h.reason ?? ""] ?? t("échec", "failed")}</Badge>}</td></tr>
            ))}</tbody>
          </table></div>)}

        {tab === "emails" && <Outbox />}
        {tab === "droits" && <PermissionMatrix />}
        {tab === "securite" && <SecurityPolicy />}
      </Card>

      <AnimatePresence>{editing && <EditUserModal u={editing} onClose={() => setEditing(null)} />}</AnimatePresence>
      <AnimatePresence>{deleting && <ConfirmModal title={t(`Supprimer ${deleting.name} ?`, `Delete ${deleting.name}?`)} text={t("Le compte et ses accès sont supprimés définitivement. Ses actions passées restent dans le journal d'audit. Pour suspendre seulement l'accès, préférez « Désactiver ».", "The account and its access are removed for good. Past actions stay in the audit log. To only suspend access, use “Disable”.")} confirm={t("Supprimer le compte", "Delete the account")}
        onConfirm={() => { deleteUser(deleting.id); logLocal({ action: t("compte supprimé", "account deleted"), target: deleting.email, status: "ok" }); toast({ tone: "success", title: t("Compte supprimé", "Account deleted"), body: deleting.name }); }} onClose={() => setDeleting(null)} />}</AnimatePresence>
      <AnimatePresence>{temp && <TempPasswordModal who={temp.who} email={temp.email} pw={temp.pw} invite={temp.invite} onClose={() => setTemp(null)} />}</AnimatePresence>
      <AnimatePresence>{adding && <AddUserModal onClose={() => setAdding(false)} onDone={(name, email, pw) => { setAdding(false); setTemp({ who: name, email, pw, invite: true }); logLocal({ action: t("compte créé", "account created"), target: name, status: "ok" }); }} />}</AnimatePresence>
    </Page>
  );
}

const MAIL_TYPE: Record<string, [string, string]> = {
  reinitialisation: ["Lien de réinitialisation", "Reset link"], invitation: ["Invitation", "Invitation"], confirmation: ["Mot de passe modifié", "Password changed"],
  verrouillage: ["Compte verrouillé", "Account locked"], alerte_admin: ["Alerte administrateur", "Admin alert"], role: ["Changement de rôle", "Role change"],
  reclamation: ["Nouvelle réclamation", "New complaint"], attribution: ["Réclamation attribuée", "Complaint assigned"], reclamation_close: ["Réclamation close", "Complaint closed"],
  escalade: ["Escalade à valider", "Escalation to sign off"], email_modifie: ["Adresse modifiée", "Address changed"], escalade_decision: ["Décision d'escalade", "Escalation decision"], annonce: ["Annonce", "Announcement"],
};

/** Every email sent by the platform, with its delivery status (the content is never stored). */
function Outbox() {
  const { t, lang } = useApp();
  const { emails, smtp } = useAuth();
  const ST: Record<string, [string, string, Tone]> = { envoye: ["Envoyé", "Sent", "success"], echec: ["Échec", "Failed", "error"], non_configure: ["Non envoyé (SMTP absent)", "Not sent (no SMTP)", "warning"], en_attente: ["En cours", "Sending", "blue"] };
  return (
    <div>
      <div className={`auth-alert ${smtp?.configured ? "success" : "warning"}`} style={{ margin: "0 0 16px" }}>
        {smtp?.configured ? <Check size={18} /> : <TriangleAlert size={18} />}
        {smtp?.configured
          ? t(`Serveur d'envoi branché : ${smtp.host}. Les emails partent vraiment.`, `Mail server connected: ${smtp.host}. Emails really go out.`)
          : t("Aucun serveur d'envoi réglé : les emails sont tracés ici mais ne partent pas. Remplissez BANKSYNTH_SMTP_* dans le fichier .env (voir README).", "No mail server set: emails are logged here but not sent. Fill BANKSYNTH_SMTP_* in the .env file (see README).")}
      </div>
      {emails.length === 0 ? <Empty icon={Mail} title={t("Aucun email", "No email")} text={t("Les emails envoyés par la plateforme s'afficheront ici.", "Emails sent by the platform will show here.")} /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>{t("Date", "Date")}</th><th>{t("Destinataire", "Recipient")}</th><th>{t("Objet", "Subject")}</th><th>{t("Statut", "Status")}</th></tr></thead>
          <tbody>{emails.map((m) => (
            <tr key={m.id}>
              <td className="num">{fmt(m.at)}</td><td>{m.to}</td>
              <td><b>{m.subject}</b><div className="t-xs muted">{(MAIL_TYPE[m.type] ?? [m.type, m.type])[lang === "fr" ? 0 : 1]}</div></td>
              <td><Badge tone={(ST[m.status] ?? ST.en_attente)[2]} dot>{(ST[m.status] ?? ST.en_attente)[lang === "fr" ? 0 : 1]}</Badge>{m.error && <div className="t-xs" style={{ color: "var(--error-600)", maxWidth: 280 }}>{m.error}</div>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

function PermissionMatrix() {
  const { t, lang } = useApp();
  const roles = Object.keys(ROLES) as Role[];
  const pageNames: Record<PageKey, [string, string]> = {
    dashboard: ["Tableau de bord", "Dashboard"], alertes: ["Alertes", "Alerts"], escalades: ["Escalades", "Escalations"], systeme: ["Supervision système", "System monitoring"], reclamations: ["Réclamations", "Complaints"], annonces: ["Annonces", "Announcements"], assistant: ["Assistant", "Assistant"], lab: ["Lab synthétique", "Synthetic lab"],
    benchmark: ["Benchmark", "Benchmark"], ops: ["Pilotage et ROI", "Performance & ROI"], audit: ["Journal d'audit", "Audit log"],
    parametres: ["Paramètres", "Settings"], admin: ["Administration", "Administration"], profil: ["Mon profil", "My profile"],
  };
  const actionNames: Record<Action, [string, string]> = {
    explain: ["Demander une explication", "Request an explanation"], decide: ["Décider fraude / légitime", "Decide fraud / legitimate"],
    block: ["Valider un blocage", "Sign off a block"], export_audit: ["Exporter le journal", "Export the log"], view_all_audit: ["Voir tout le journal", "See the whole log"],
    manage_users: ["Gérer les comptes", "Manage accounts"], edit_settings: ["Modifier modèles et seuils", "Edit models and thresholds"], simulate_outage: ["Simuler une panne", "Simulate an outage"],
  };
  const cell = (ok: boolean, key: string) => <td key={key} style={{ textAlign: "center" }}>{ok ? <Check size={18} color="var(--success-500)" aria-label="oui" /> : <span className="muted">—</span>}</td>;
  return (
    <div className="table-wrap"><table className="matrix">
      <thead><tr><th>{t("Page ou action", "Page or action")}</th>{roles.map((r) => <th key={r} style={{ textAlign: "center" }}><Badge tone={ROLES[r].tone}>{ROLES[r][lang]}</Badge></th>)}</tr></thead>
      <tbody>
        <tr className="group-row"><td colSpan={5}>{t("Pages", "Pages")}</td></tr>
        {(Object.keys(PAGES) as PageKey[]).map((p) => <tr key={p}><td>{pageNames[p][lang === "fr" ? 0 : 1]}</td>{roles.map((r) => cell(PAGES[p].includes(r), r))}</tr>)}
        <tr className="group-row"><td colSpan={5}>{t("Actions", "Actions")}</td></tr>
        {(Object.keys(ACTIONS) as Action[]).map((a) => <tr key={a}><td>{actionNames[a][lang === "fr" ? 0 : 1]}</td>{roles.map((r) => cell(ACTIONS[a].includes(r), r))}</tr>)}
      </tbody>
    </table></div>
  );
}

function SecurityPolicy() {
  const { t, toast } = useApp();
  const [p, setP] = useState<Policy>(getPolicy);
  const num = (k: keyof Policy, min: number, max: number) => (
    <span className="input" style={{ width: 120 }}><input type="number" min={min} max={max} value={p[k] as number} onChange={(e) => setP({ ...p, [k]: Math.max(min, Math.min(max, Number(e.target.value) || min)) })} /></span>
  );
  const rows: [string, string, ReactNode][] = [
    [t("Tentatives avant verrouillage", "Attempts before lock-out"), t("Le compte se verrouille après ce nombre d'échecs. Seul un administrateur le débloque.", "The account locks after this many failures. Only an administrator unlocks it."), num("maxFailed", 2, 10)],
    [t("Déconnexion après inactivité (min)", "Sign-out after inactivity (min)"), t("Recommandé : 15 minutes pour un poste bancaire.", "Recommended: 15 minutes for a banking workstation."), num("idleMinutes", 1, 120)],
    [t("Longueur minimale du mot de passe", "Minimum password length"), t("Appliquée aux nouveaux mots de passe.", "Applied to new passwords."), num("minLength", 8, 32)],
    [t("Renouvellement du mot de passe (jours)", "Password renewal (days)"), t("Rappel affiché à l'utilisateur.", "Reminder shown to the user."), num("passwordDays", 30, 365)],
  ];
  return (
    <div className="card-body">
      {rows.map(([title, desc, input]) => <div key={title} className="setting"><div><h3>{title}</h3><p>{desc}</p></div><div>{input}</div></div>)}
      <div className="setting"><div><h3>{t("Changement obligatoire après réinitialisation", "Mandatory change after a reset")}</h3><p>{t("L'utilisateur doit choisir son mot de passe à la connexion suivante.", "The user must choose their password at next sign-in.")}</p></div>
        <div><label className="check-row" style={{ padding: 0 }}><input type="checkbox" checked={p.forceChangeOnReset} onChange={(e) => setP({ ...p, forceChangeOnReset: e.target.checked })} />{t("Activé", "On")}</label></div></div>
      <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}>
        <button className="btn" onClick={() => setP(DEFAULT_POLICY)}>{t("Valeurs recommandées", "Recommended values")}</button>
        <button className="btn primary" onClick={() => { savePolicy(p); logLocal({ action: t("politique de sécurité modifiée", "security policy changed"), target: "plateforme", status: "ok" }); toast({ tone: "success", title: t("Politique enregistrée", "Policy saved") }); }}>{t("Enregistrer", "Save")}</button>
      </div>
    </div>
  );
}
