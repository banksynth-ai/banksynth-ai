// Sign-in, forgotten password and forced password change.
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, KeyRound, Languages, Lock, Mail, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { DEMO_ACCOUNTS, IDLE_MINUTES, passwordChecks, ROLES, useAuth } from "../auth";
import type { Role } from "../auth";
import { useApp } from "../state";
import "../landing.css";

function Shell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useApp();
  return (
    <div className="auth">
      <div className="auth-form-side">
        <div className="auth-top">
          <Link to="/" className="lp-logo"><span className="logo-mark"><ShieldCheck size={18} /></span>BankSynth AI</Link>
          <button className="btn ghost sm" onClick={() => setLang(lang === "fr" ? "en" : "fr")}><Languages size={16} />{lang.toUpperCase()}</button>
        </div>
        <div className="auth-box">{children}</div>
        <p className="auth-legal t-xs">{t("Console interne · environnement de démonstration · données synthétiques, aucune donnée client réelle.", "Internal console · demo environment · synthetic data, no real customer data.")}</p>
      </div>
      <aside className="auth-art" aria-hidden="true">
        <div className="auth-art-inner">
          <div className="auth-quote">
            <span className="lp-eyebrow-dark">{t("Mesuré sur 90 réponses", "Measured on 90 answers")}</span>
            <p className="auth-big">0</p>
            <p className="auth-big-label">{t("réponse fausse montrée à un analyste par la cascade vérifiée", "wrong answers shown to an analyst by the verified cascade")}</p>
          </div>
          <ol className="auth-steps">
            {[[t("Règles", "Rules"), "precheck()"], [t("Modèle A", "Model A"), "Qwen2.5 1.5B"], [t("Vérificateur", "Verifier"), "Pydantic + SHAP"], [t("Modèle B", "Model B"), "Mistral 7B"], [t("Humain", "Human"), t("décide", "decides")]].map(([a, b], i) => (
              <li key={a} style={{ animationDelay: `${i * 0.12}s` }}><span>{i + 1}</span><div><b>{a}</b><small>{b}</small></div></li>
            ))}
          </ol>
        </div>
      </aside>
    </div>
  );
}

function Field({ icon: I, label, children, error }: { icon: typeof Mail; label: string; children: ReactNode; error?: boolean }) {
  return (
    <label className="auth-field">
      <span className="auth-label">{label}</span>
      <span className={`input ${error ? "invalid" : ""}`}><I size={18} />{children}</span>
    </label>
  );
}

function PasswordInput({ value, onChange, label, autoComplete, error }: { value: string; onChange: (v: string) => void; label: string; autoComplete: string; error?: boolean }) {
  const [show, setShow] = useState(false);
  const { t } = useApp();
  return (
    <Field icon={Lock} label={label} error={error}>
      <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required />
      <button type="button" className="btn ghost icon sm" onClick={() => setShow(!show)} aria-label={show ? t("Masquer le mot de passe", "Hide password") : t("Afficher le mot de passe", "Show password")}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
    </Field>
  );
}

export function Login() {
  const { t, lang, log, notify } = useApp();
  const { login, user, expired } = useAuth();
  const go = useNavigate();
  const loc = useLocation();
  const next = new URLSearchParams(loc.search).get("next") || "/dashboard";
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) go(user.mustChange ? "/nouveau-mot-de-passe" : next, { replace: true }); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e?: FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true); setErr(null);
    const r = await login(creds?.email ?? email, creds?.password ?? pw);
    setBusy(false);
    if (r.ok) {
      log({ actor: r.user.name, action: t("connexion", "sign-in"), target: ROLES[r.user.role][lang], status: "info" });
      return;
    }
    if (r.reason === "locked") {
      setErr(t("Compte verrouillé après 3 essais. Un administrateur doit le débloquer.", "Account locked after 3 attempts. An administrator must unlock it."));
      notify({ title: t("Compte verrouillé", "Account locked"), body: email, en: { title: "Account locked", body: email }, to: "/admin", tone: "error", roles: ["admin"] });
    } else if (r.reason === "disabled") setErr(t("Ce compte est désactivé. Contactez l'administrateur.", "This account is disabled. Contact the administrator."));
    else if (r.reason === "bad_password") setErr(t(`Email ou mot de passe incorrect. ${r.left} essai(s) avant verrouillage.`, `Wrong email or password. ${r.left} attempt(s) left before lock-out.`));
    else setErr(t("Email ou mot de passe incorrect.", "Wrong email or password."));
  };

  return (
    <Shell>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="auth-title">{t("Connexion à la console", "Sign in to the console")}</h1>
        <p className="muted">{t("Accès réservé à l'équipe anti-fraude, au contrôle interne et à la DSI.", "For the fraud team, internal control and IT only.")}</p>
        {expired && <div className="auth-alert warning"><TriangleAlert size={18} />{t(`Session expirée après ${IDLE_MINUTES} minutes d'inactivité. Reconnectez-vous.`, `Session expired after ${IDLE_MINUTES} minutes of inactivity. Please sign in again.`)}</div>}
        <form onSubmit={submit} className="auth-fields" noValidate>
          <Field icon={Mail} label={t("Email professionnel", "Work email")} error={!!err}>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" placeholder="prenom.nom@banque.fr" required autoFocus />
          </Field>
          <PasswordInput label={t("Mot de passe", "Password")} value={pw} onChange={setPw} autoComplete="current-password" error={!!err} />
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="t-sm muted">{t(`Déconnexion auto. après ${IDLE_MINUTES} min`, `Auto sign-out after ${IDLE_MINUTES} min`)}</span>
            <Link to="/mot-de-passe-oublie" className="t-sm auth-link">{t("Mot de passe oublié ?", "Forgot password?")}</Link>
          </div>
          <AnimatePresence>{err && <motion.div className="auth-alert error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0 }} role="alert"><X size={18} />{err}</motion.div>}</AnimatePresence>
          <button className="btn primary auth-submit" disabled={busy || !email || !pw}>{busy ? t("Vérification…", "Checking…") : t("Se connecter", "Sign in")}<ArrowRight size={18} /></button>
        </form>

        <div className="auth-divider"><span>{t("Comptes de démonstration", "Demo accounts")}</span></div>
        <div className="demo-accounts">
          {DEMO_ACCOUNTS.map((a) => (
            <button key={a.role} className={`demo-acc ${ROLES[a.role].tone}`} onClick={() => { setEmail(a.email); setPw(a.password); submit(undefined, a); }} disabled={busy}>
              <b>{ROLES[a.role][lang]}</b><small>{ROLES[a.role][lang === "fr" ? "descFr" : "descEn"]}</small>
            </button>
          ))}
        </div>
        <p className="t-xs muted" style={{ marginTop: 12 }}>
          {t("Mots de passe de démo : ", "Demo passwords: ")}<code>Analyste#2026</code>, <code>Superviseur#2026</code>, <code>Auditeur#2026</code>, <code>Admin#2026</code>
          {" · "}<button type="button" className="auth-reset" onClick={() => { try { ["bs-users", "bs-reset-requests", "bs-logins"].forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ } window.location.reload(); }}>{t("Réinitialiser la démo", "Reset the demo")}</button>
        </p>
      </motion.div>
    </Shell>
  );
}

export function ForgotPassword() {
  const { t, notify } = useApp();
  const { requestReset } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    requestReset(email);
    notify({ title: t("Demande de réinitialisation", "Password reset request"), body: email, en: { title: "Password reset request", body: email }, to: "/admin?tab=demandes", tone: "warning", roles: ["admin"] });
    setSent(true);
  };
  return (
    <Shell>
      <Link to="/connexion" className="auth-back"><ArrowLeft size={16} />{t("Retour à la connexion", "Back to sign-in")}</Link>
      <AnimatePresence mode="wait">
        {!sent ? (
          <motion.div key="form" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <span className="ficon brand lg" style={{ marginBottom: 20 }}><KeyRound size={24} /></span>
            <h1 className="auth-title">{t("Mot de passe oublié", "Forgot your password")}</h1>
            <p className="muted">{t("Dans un outil interne, on ne reçoit pas de lien par mail : la demande part à l'administrateur, qui vous donne un mot de passe temporaire à changer dès la connexion.", "In an internal tool there is no email link: the request goes to the administrator, who gives you a temporary password to change at sign-in.")}</p>
            <form onSubmit={submit} className="auth-fields">
              <Field icon={Mail} label={t("Email professionnel", "Work email")}>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus placeholder="prenom.nom@banque.fr" />
              </Field>
              <button className="btn primary auth-submit" disabled={!email}>{t("Envoyer la demande", "Send the request")}<ArrowRight size={18} /></button>
            </form>
          </motion.div>
        ) : (
          <motion.div key="sent" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
            <span className="ficon success lg" style={{ marginBottom: 20 }}><Check size={24} /></span>
            <h1 className="auth-title">{t("Demande envoyée", "Request sent")}</h1>
            <p className="muted">{t("Si un compte existe pour cette adresse, l'administrateur a reçu la demande. Il vous communiquera un mot de passe temporaire par un canal interne.", "If an account exists for this address, the administrator has received the request. They will give you a temporary password through an internal channel.")}</p>
            <p className="t-sm muted" style={{ marginTop: 12 }}>{t("Démo : connectez-vous avec le compte Admin, menu Administration → Demandes.", "Demo: sign in with the Admin account, Administration → Requests.")}</p>
            <Link to="/connexion" className="btn auth-submit" style={{ marginTop: 24, textDecoration: "none" }}>{t("Retour à la connexion", "Back to sign-in")}</Link>
          </motion.div>
        )}
      </AnimatePresence>
    </Shell>
  );
}

export function PasswordChecklist({ pw }: { pw: string }) {
  const { lang } = useApp();
  return (
    <ul className="pw-checks">
      {passwordChecks(pw).map((c) => <li key={c.fr} className={c.ok ? "ok" : ""}>{c.ok ? <Check size={14} /> : <span className="pw-dot" />}{c[lang]}</li>)}
    </ul>
  );
}

export function ChangePassword() {
  const { t, log, toast } = useApp();
  const { user, changePassword, logout } = useAuth();
  const go = useNavigate();
  const [cur, setCur] = useState("");
  const [nw, setNw] = useState("");
  const [conf, setConf] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!user) return null;
  const strong = passwordChecks(nw).every((c) => c.ok);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (nw !== conf) return setErr(t("Les deux mots de passe ne correspondent pas.", "The two passwords do not match."));
    if (nw === cur) return setErr(t("Le nouveau mot de passe doit être différent.", "The new password must be different."));
    if (!(await changePassword(cur, nw))) return setErr(t("Mot de passe actuel incorrect.", "Current password is wrong."));
    log({ action: t("mot de passe changé", "password changed"), target: user.email, status: "ok" });
    toast({ tone: "success", title: t("Mot de passe mis à jour", "Password updated") });
    go("/dashboard", { replace: true });
  };
  return (
    <Shell>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <span className="ficon warning lg" style={{ marginBottom: 20 }}><KeyRound size={24} /></span>
        <h1 className="auth-title">{t("Choisissez un nouveau mot de passe", "Choose a new password")}</h1>
        <p className="muted">{t(`Bonjour ${user.name}. Votre mot de passe est temporaire : changez-le pour continuer.`, `Hello ${user.name}. Your password is temporary: change it to continue.`)}</p>
        <form onSubmit={submit} className="auth-fields">
          <PasswordInput label={t("Mot de passe temporaire", "Temporary password")} value={cur} onChange={setCur} autoComplete="current-password" />
          <PasswordInput label={t("Nouveau mot de passe", "New password")} value={nw} onChange={setNw} autoComplete="new-password" />
          <PasswordChecklist pw={nw} />
          <PasswordInput label={t("Confirmer", "Confirm")} value={conf} onChange={setConf} autoComplete="new-password" error={!!conf && conf !== nw} />
          {err && <div className="auth-alert error" role="alert"><X size={18} />{err}</div>}
          <button className="btn primary auth-submit" disabled={!strong || !conf}>{t("Enregistrer et continuer", "Save and continue")}<ArrowRight size={18} /></button>
          <button type="button" className="btn ghost" onClick={() => logout()}>{t("Se déconnecter", "Sign out")}</button>
        </form>
      </motion.div>
    </Shell>
  );
}

export function roleLabel(r: Role, lang: "fr" | "en") { return ROLES[r][lang]; }
