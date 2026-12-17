// My profile: identity, password, preferences and my own recent actions.
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Camera, KeyRound, Save, ScrollText, Trash2 } from "lucide-react";
import { ACTIONS, PAGES, passwordChecks, ROLES, useAuth } from "../auth";
import type { Action, Page as PageKey } from "../auth";
import { Avatar, Badge, ButtonGroup, Card, Empty, Page, PageHead } from "../components/ui";
import { useApp, logLocal } from "../state";
import type { Lang } from "../state";
import { PasswordChecklist } from "./Auth";

export default function Profile({ theme, setTheme }: { theme: "light" | "dark"; setTheme: (t: "light" | "dark") => void }) {
  const { t, lang, setLang, audit, toast, log } = useApp();
  const { user, updateProfile, changePassword } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [team, setTeam] = useState(user?.team ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const file = useRef<HTMLInputElement>(null);

  /** Reads an image, crops it to a square and shrinks it to 256 px so it fits in browser storage. */
  const onPhoto = (f?: File) => {
    if (!f || !user) return;
    if (!f.type.startsWith("image/")) return toast({ tone: "error", title: t("Format non pris en charge", "Unsupported format"), body: t("Choisissez une image JPG, PNG ou WebP.", "Choose a JPG, PNG or WebP image.") });
    if (f.size > 8 * 1024 * 1024) return toast({ tone: "error", title: t("Image trop lourde", "Image too large"), body: t("8 Mo maximum.", "8 MB maximum.") });
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height), c = document.createElement("canvas");
      c.width = c.height = 256;
      c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
      updateProfile({ photo: c.toDataURL("image/jpeg", 0.85) });
      URL.revokeObjectURL(img.src);
      log({ action: t("photo de profil modifiée", "profile photo changed"), target: user.email, status: "info" });
      toast({ tone: "success", title: t("Photo mise à jour", "Photo updated") });
    };
    img.src = URL.createObjectURL(f);
  };
  const [cur, setCur] = useState(""), [nw, setNw] = useState(""), [conf, setConf] = useState("");
  if (!user) return null;
  const mine = audit.filter((e) => e.actor === user.name).slice(0, 6);
  const pages = (Object.keys(PAGES) as PageKey[]).filter((p) => PAGES[p].includes(user.role)).length;
  const actions = (Object.keys(ACTIONS) as Action[]).filter((a) => ACTIONS[a].includes(user.role)).length;

  const saveProfile = () => {
    updateProfile({ name: name.trim() || user.name, team: team.trim(), phone: phone.trim() });
    log({ action: t("profil modifié", "profile updated"), target: user.email, status: "info" });
    toast({ tone: "success", title: t("Profil enregistré", "Profile saved") });
  };
  const savePw = async (e: FormEvent) => {
    e.preventDefault();
    if (nw !== conf) return toast({ tone: "error", title: t("Les mots de passe ne correspondent pas", "Passwords do not match") });
    if (!(await changePassword(cur, nw))) return toast({ tone: "error", title: t("Mot de passe actuel incorrect", "Current password is wrong") });
    setCur(""); setNw(""); setConf("");
    logLocal({ action: t("mot de passe changé", "password changed"), target: user.email, status: "ok" });
    toast({ tone: "success", title: t("Mot de passe mis à jour", "Password updated") });
  };

  return (
    <Page>
      <div className="profile-hero">
        <div className="profile-cover" />
        <div className="profile-id">
          <div className="photo-edit">
            <Avatar name={user.name} tone="brand" src={user.photo} />
            <button className="photo-btn" onClick={() => file.current?.click()} aria-label={t("Changer la photo", "Change photo")}><Camera size={16} /></button>
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          <div>
            <h1>{user.name}</h1>
            <p className="muted">{user.email} · {user.team}</p>
          </div>
          <div className="row" style={{ marginLeft: "auto", marginBottom: 8 }}>
            <Badge tone={ROLES[user.role].tone} dot>{ROLES[user.role][lang]}</Badge>
            <button className="btn sm" onClick={() => file.current?.click()}><Camera size={16} />{user.photo ? t("Changer la photo", "Change photo") : t("Ajouter une photo", "Add a photo")}</button>
            {user.photo && <button className="btn sm" onClick={() => { updateProfile({ photo: undefined }); log({ action: t("photo de profil supprimée", "profile photo removed"), target: user.email, status: "info" }); toast({ tone: "success", title: t("Photo supprimée", "Photo removed") }); }}><Trash2 size={16} />{t("Supprimer", "Remove")}</button>}
          </div>
        </div>
      </div>
      <PageHead title={t("Mon profil", "My profile")} description={t(`Votre rôle donne accès à ${pages} pages et ${actions} actions. Les droits sont gérés par l'administrateur.`, `Your role gives access to ${pages} pages and ${actions} actions. Rights are managed by the administrator.`)} />

      <div className="grid g-2 mb">
        <Card title={t("Identité", "Identity")} description={t("Votre nom signe chaque action dans le journal d'audit.", "Your name signs every action in the audit log.")}
          foot={<button className="btn primary sm" onClick={saveProfile}><Save size={16} />{t("Enregistrer", "Save")}</button>}>
          <div className="card-body form-grid" style={{ paddingTop: 0 }}>
            <label><span className="auth-label">{t("Nom affiché", "Display name")}</span><span className="input"><input value={name} onChange={(e) => setName(e.target.value)} /></span></label>
            <label><span className="auth-label">{t("Équipe", "Team")}</span><span className="input"><input value={team} onChange={(e) => setTeam(e.target.value)} /></span></label>
            <label><span className="auth-label">{t("Téléphone professionnel", "Work phone")}</span><span className="input"><input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+33 1 23 45 67 89" /></span></label>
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
