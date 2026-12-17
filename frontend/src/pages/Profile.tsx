// My profile: identity, password, preferences and my own recent actions.
import { useState } from "react";
import type { FormEvent } from "react";
import { KeyRound, Save, ScrollText } from "lucide-react";
import { ACTIONS, PAGES, passwordChecks, ROLES, useAuth } from "../auth";
import type { Action, Page as PageKey } from "../auth";
import { Avatar, Badge, ButtonGroup, Card, Empty, Page, PageHead } from "../components/ui";
import { useApp } from "../state";
import type { Lang } from "../state";
import { PasswordChecklist } from "./Auth";

export default function Profile({ theme, setTheme }: { theme: "light" | "dark"; setTheme: (t: "light" | "dark") => void }) {
  const { t, lang, setLang, audit, toast, log } = useApp();
  const { user, updateProfile, changePassword } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [team, setTeam] = useState(user?.team ?? "");
  const [cur, setCur] = useState(""), [nw, setNw] = useState(""), [conf, setConf] = useState("");
  if (!user) return null;
  const mine = audit.filter((e) => e.actor === user.name).slice(0, 6);
  const pages = (Object.keys(PAGES) as PageKey[]).filter((p) => PAGES[p].includes(user.role)).length;
  const actions = (Object.keys(ACTIONS) as Action[]).filter((a) => ACTIONS[a].includes(user.role)).length;

  const saveProfile = () => {
    updateProfile({ name: name.trim() || user.name, team: team.trim() });
    log({ action: t("profil modifié", "profile updated"), target: user.email, status: "info" });
    toast({ tone: "success", title: t("Profil enregistré", "Profile saved") });
  };
  const savePw = async (e: FormEvent) => {
    e.preventDefault();
    if (nw !== conf) return toast({ tone: "error", title: t("Les mots de passe ne correspondent pas", "Passwords do not match") });
    if (!(await changePassword(cur, nw))) return toast({ tone: "error", title: t("Mot de passe actuel incorrect", "Current password is wrong") });
    setCur(""); setNw(""); setConf("");
    log({ action: t("mot de passe changé", "password changed"), target: user.email, status: "ok" });
    toast({ tone: "success", title: t("Mot de passe mis à jour", "Password updated") });
  };

  return (
    <Page>
      <div className="profile-hero">
        <div className="profile-cover" />
        <div className="profile-id">
          <Avatar name={user.name} tone="brand" />
          <div>
            <h1>{user.name}</h1>
            <p className="muted">{user.email} · {user.team}</p>
          </div>
          <Badge tone={ROLES[user.role].tone} dot>{ROLES[user.role][lang]}</Badge>
        </div>
      </div>
      <PageHead title={t("Mon profil", "My profile")} description={t(`Votre rôle donne accès à ${pages} pages et ${actions} actions. Les droits sont gérés par l'administrateur.`, `Your role gives access to ${pages} pages and ${actions} actions. Rights are managed by the administrator.`)} />

      <div className="grid g-2 mb">
        <Card title={t("Identité", "Identity")} description={t("Votre nom signe chaque action dans le journal d'audit.", "Your name signs every action in the audit log.")}
          foot={<button className="btn primary sm" onClick={saveProfile}><Save size={16} />{t("Enregistrer", "Save")}</button>}>
          <div className="card-body form-grid" style={{ paddingTop: 0 }}>
            <label><span className="auth-label">{t("Nom affiché", "Display name")}</span><span className="input"><input value={name} onChange={(e) => setName(e.target.value)} /></span></label>
            <label><span className="auth-label">{t("Équipe", "Team")}</span><span className="input"><input value={team} onChange={(e) => setTeam(e.target.value)} /></span></label>
            <label><span className="auth-label">Email</span><span className="input disabled"><input value={user.email} disabled /></span></label>
            <label><span className="auth-label">{t("Rôle", "Role")}</span><span className="input disabled"><input value={ROLES[user.role][lang]} disabled /></span></label>
          </div>
        </Card>

        <Card title={t("Mot de passe", "Password")} description={t("Choisissez un mot de passe que vous n'utilisez nulle part ailleurs.", "Choose a password you use nowhere else.")}>
          <form className="card-body auth-fields" style={{ paddingTop: 0, marginTop: 0 }} onSubmit={savePw}>
            <label><span className="auth-label">{t("Mot de passe actuel", "Current password")}</span><span className="input"><KeyRound size={18} /><input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></span></label>
            <label><span className="auth-label">{t("Nouveau mot de passe", "New password")}</span><span className="input"><KeyRound size={18} /><input type="password" value={nw} onChange={(e) => setNw(e.target.value)} autoComplete="new-password" /></span></label>
            {nw && <PasswordChecklist pw={nw} />}
            <label><span className="auth-label">{t("Confirmer", "Confirm")}</span><span className={`input ${conf && conf !== nw ? "invalid" : ""}`}><KeyRound size={18} /><input type="password" value={conf} onChange={(e) => setConf(e.target.value)} autoComplete="new-password" /></span></label>
            <button className="btn sm" disabled={!cur || !passwordChecks(nw).every((c) => c.ok) || nw !== conf}>{t("Changer le mot de passe", "Change password")}</button>
          </form>
        </Card>
      </div>

      <div className="grid g-2">
        <Card title={t("Préférences", "Preferences")}>
          <div className="card-body" style={{ paddingTop: 0, display: "grid", gap: 16 }}>
            <div className="row" style={{ justifyContent: "space-between" }}><span>{t("Langue", "Language")}</span><ButtonGroup size="sm" value={lang} onChange={(v: Lang) => setLang(v)} options={[{ value: "fr", label: "Français" }, { value: "en", label: "English" }]} /></div>
            <div className="row" style={{ justifyContent: "space-between" }}><span>{t("Thème", "Theme")}</span><ButtonGroup size="sm" value={theme} onChange={setTheme} options={[{ value: "light", label: t("Clair", "Light") }, { value: "dark", label: t("Sombre", "Dark") }]} /></div>
          </div>
        </Card>
        <Card title={t("Mes dernières actions", "My recent actions")}>
          {mine.length === 0 ? <Empty icon={ScrollText} title={t("Rien pour l'instant", "Nothing yet")} text={t("Vos décisions et actions apparaîtront ici.", "Your decisions and actions will show here.")} /> : (
            <ul className="mini-feed">{mine.map((e) => <li key={e.id}><span className="num muted">{e.time}</span><span>{e.action}</span><Badge tone="gray">{e.target}</Badge></li>)}</ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
