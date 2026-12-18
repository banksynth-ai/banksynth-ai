// Sign-in, forgotten password and forced password change.
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, KeyRound, Languages, Lock, Mail, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { DEMO_ACCOUNTS, getPolicy, passwordChecks, ROLES, useAuth } from "../auth";
import type { Role } from "../auth";
import { useApp, logLocal, notifyLocal } from "../state";
import "../landing.css";
import "../auth.css";

/** Guilloche: the engraved interlaced curves printed on banknotes and cheques (hypotrochoids). */
function rosette(R: number, r: number, d: number, turns: number, cx = 440, cy = 440) {
  const pts: string[] = [];
  const n = 1400;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2 * turns;
    const x = cx + (R - r) * Math.cos(a) + d * Math.cos(((R - r) / r) * a);
    const y = cy + (R - r) * Math.sin(a) - d * Math.sin(((R - r) / r) * a);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}
const ROSETTES = [rosette(300, 63, 120, 21), rosette(250, 45, 160, 9), rosette(200, 25, 55, 1)];

function Shell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useApp();
  const rows: [string, string, string, boolean][] = [
    ["BAF-859352", t("score 0,94 · explication vérifiée", "score 0.94 · verified explanation"), "1,8 s", false],
    ["BAF-816641", t("score 0,98 · blocage validé par un humain", "score 0.98 · block signed off by a human"), "—", true],
    ["BAF-876778", t("score 0,83 · explication vérifiée", "score 0.83 · verified explanation"), "2,4 s", false],
    ["BAF-802215", t("question sensible · transmise à l'analyste", "sensitive question · sent to an analyst"), "0,1 s", true],
    ["BAF-861043", t("score 0,91 · explication vérifiée", "score 0.91 · verified explanation"), "3,1 s", false],
  ];
  const micro = "BANKSYNTH · " + t("CONSOLE INTERNE · ACCÈS JOURNALISÉ · ", "INTERNAL CONSOLE · LOGGED ACCESS · ");
  return (
    <div className="signin">
      <aside className="lg-vault">
        <svg className="lg-rosette" viewBox="0 0 880 880" aria-hidden="true">
          <g className="r1"><path d={ROSETTES[0]} fill="none" stroke="#60A5FA" strokeWidth="0.6" opacity="0.5" /></g>
          <g className="r2"><path d={ROSETTES[1]} fill="none" stroke="#5EEAD4" strokeWidth="0.6" opacity="0.35" /></g>
          <g className="r3"><path d={ROSETTES[2]} fill="none" stroke="#93C5FD" strokeWidth="0.8" opacity="0.35" /></g>
        </svg>
        <Link to="/" className="lg-brand"><span className="lg-mark"><ShieldCheck size={18} /></span>BankSynth</Link>
        <motion.div className="lg-pitch" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: .8, ease: [0.22, 1, 0.36, 1] }}>
          <span className="lg-eyebrow">{t("Espace collaborateurs", "Staff workspace")}</span>
          <h1>{t("La confiance", "Trust is")} <i>{t("se vérifie.", "verified.")}</i></h1>
          <p>{t("Chaque alerte de fraude arrive avec ses vraies causes, contrôlées avant de vous être montrées. La décision reste humaine, et chaque geste est tracé.", "Every fraud alert comes with its real causes, checked before you see them. The decision stays human, and every action is recorded.")}</p>
          <div className="lg-ledger" aria-hidden="true">
            <ul>
              {[...rows, ...rows].map(([id, what, time, esc], i) => (
                <li key={i}><code>{id}</code><span>{what}</span><span className={`ok${esc ? " esc" : ""}`}>{time}</span></li>
              ))}
            </ul>
          </div>
        </motion.div>
        <div className="lg-micro" aria-hidden="true"><span>{micro.repeat(12)}</span></div>
      </aside>
      <section className="lg-side">
        <div className="lg-top">
          <button onClick={() => setLang(lang === "fr" ? "en" : "fr")} aria-label={t("Changer de langue", "Change language")}><Languages size={16} />{lang.toUpperCase()}</button>
          <Link to="/"><ArrowLeft size={16} />{t("Accueil", "Home")}</Link>
        </div>
        <motion.div className="lg-form" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .6, delay: .15, ease: [0.22, 1, 0.36, 1] }}>
          {children}
          <div className="lg-seal"><Lock size={18} />{t("Mots de passe chiffrés (PBKDF2), session fermée après 15 minutes d'inactivité, chaque action journalisée.", "Hashed passwords (PBKDF2), session closed after 15 idle minutes, every action logged.")}</div>
        </motion.div>
      </section>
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
  const { t, lang, log } = useApp();
  const { login, user, expired, mode } = useAuth();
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
    if (r.reason === "offline") setErr(t("Le serveur ne répond pas. Lancez l'API (lancer_app.bat) puis réessayez.", "The server does not answer. Start the API and try again."));
    else if (r.reason === "locked") {
      setErr(mode === "api"
        ? t(`Compte verrouillé après ${getPolicy().maxFailed} essais. Un email vous a été envoyé : réinitialisez votre mot de passe pour le débloquer.`, `Account locked after ${getPolicy().maxFailed} attempts. An email was sent: reset your password to unlock it.`)
        : t(`Compte verrouillé après ${getPolicy().maxFailed} essais. Un administrateur doit le débloquer.`, `Account locked after ${getPolicy().maxFailed} attempts. An administrator must unlock it.`));
      notifyLocal({ title: t("Compte verrouillé", "Account locked"), body: email, en: { title: "Account locked", body: email }, to: "/admin", tone: "error", roles: ["admin"] });
    } else if (r.reason === "disabled") setErr(t("Ce compte est désactivé. Contactez l'administrateur.", "This account is disabled. Contact the administrator."));
    else if (r.reason === "bad_password") setErr(t(`Email ou mot de passe incorrect. ${r.left} essai(s) avant verrouillage.`, `Wrong email or password. ${r.left} attempt(s) left before lock-out.`));
    else setErr(t("Email ou mot de passe incorrect.", "Wrong email or password."));
  };

  return (
    <Shell>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="auth-title">{t("Connexion à la console", "Sign in to the console")}</h1>
        <p className="muted">{t("Accès réservé à l'équipe anti-fraude, au contrôle interne et à la DSI.", "For the fraud team, internal control and IT only.")}</p>
        {mode === "demo" && <div className="auth-alert warning"><TriangleAlert size={18} />{t("Version démo sans serveur : rien n'est enregistré dans la base et aucun email n'est envoyé. La vraie application se lance avec lancer_app.bat.", "Serverless demo: nothing is saved in the database and no email is sent. The real app starts with lancer_app.bat.")}</div>}
        {expired && <div className="auth-alert warning"><TriangleAlert size={18} />{t(`Session expirée après ${getPolicy().idleMinutes} minutes d'inactivité. Reconnectez-vous.`, `Session expired after ${getPolicy().idleMinutes} minutes of inactivity. Please sign in again.`)}</div>}
        <form onSubmit={submit} className="auth-fields" noValidate>
          <Field icon={Mail} label={t("Email professionnel", "Work email")} error={!!err}>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" placeholder="prenom.nom@banque.fr" required autoFocus />
          </Field>
          <PasswordInput label={t("Mot de passe", "Password")} value={pw} onChange={setPw} autoComplete="current-password" error={!!err} />
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="t-sm muted">{t(`Déconnexion auto. après ${getPolicy().idleMinutes} min`, `Auto sign-out after ${getPolicy().idleMinutes} min`)}</span>
            <Link to="/mot-de-passe-oublie" className="t-sm auth-link">{t("Mot de passe oublié ?", "Forgot password?")}</Link>
          </div>
          <AnimatePresence>{err && <motion.div className="auth-alert error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0 }} role="alert"><X size={18} />{err}</motion.div>}</AnimatePresence>
          <button className="btn primary auth-submit" disabled={busy || !email || !pw}>{busy ? t("Vérification…", "Checking…") : t("Se connecter", "Sign in")}<ArrowRight size={18} /></button>
        </form>

        {mode === "demo" && <>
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
            {mode === "demo" && <>{" · "}<button type="button" className="auth-reset" onClick={() => { try { ["bs-users", "bs-reset-requests", "bs-logins"].forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ } window.location.reload(); }}>{t("Réinitialiser la démo", "Reset the demo")}</button></>}
          </p>
        </>}
      </motion.div>
    </Shell>
  );
}

export function ForgotPassword() {
  const { t } = useApp();
  const { requestReset, mode } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const api = mode === "api";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(false);
    try { await requestReset(email); setSent(true); } catch { setErr(true); }
    setBusy(false);
    notifyLocal({ title: t("Demande de réinitialisation", "Password reset request"), body: email, en: { title: "Password reset request", body: email }, to: "/admin?tab=demandes", tone: "warning", roles: ["admin"] });
  };
  return (
    <Shell>
      <Link to="/connexion" className="auth-back"><ArrowLeft size={16} />{t("Retour à la connexion", "Back to sign-in")}</Link>
      <AnimatePresence mode="wait">
        {!sent ? (
          <motion.div key="form" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <span className="ficon brand lg" style={{ marginBottom: 20 }}><KeyRound size={24} /></span>
            <h1 className="auth-title">{t("Mot de passe oublié", "Forgot your password")}</h1>
            <p className="muted">{api
              ? t("Saisissez votre email professionnel. Vous recevrez un lien pour choisir un nouveau mot de passe. Le lien est valable 30 minutes et ne marche qu'une fois.", "Enter your work email. You will receive a link to choose a new password. The link is valid for 30 minutes and works once.")
              : t("Version de démonstration sans serveur : la demande part à l'administrateur, qui vous donne un mot de passe temporaire.", "Serverless demo: the request goes to the administrator, who gives you a temporary password.")}</p>
            <form onSubmit={submit} className="auth-fields">
              <Field icon={Mail} label={t("Email professionnel", "Work email")}>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus placeholder="prenom.nom@banque.fr" />
              </Field>
              {err && <div className="auth-alert error" role="alert"><X size={18} />{t("Le serveur ne répond pas. Réessayez dans un instant.", "The server does not answer. Try again in a moment.")}</div>}
              <button className="btn primary auth-submit" disabled={!email || busy}>{busy ? t("Envoi…", "Sending…") : api ? t("Recevoir le lien", "Send me the link") : t("Envoyer la demande", "Send the request")}<ArrowRight size={18} /></button>
            </form>
          </motion.div>
        ) : (
          <motion.div key="sent" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
            <span className="ficon success lg" style={{ marginBottom: 20 }}><Mail size={24} /></span>
            <h1 className="auth-title">{api ? t("Vérifiez votre boîte mail", "Check your inbox") : t("Demande envoyée", "Request sent")}</h1>
            <p className="muted">{api
              ? t(`Si un compte existe pour ${email}, un email vient de partir avec un lien de réinitialisation. Pensez à regarder dans les courriers indésirables.`, `If an account exists for ${email}, an email with a reset link is on its way. Check your spam folder too.`)
              : t("Si un compte existe pour cette adresse, l'administrateur a reçu la demande.", "If an account exists for this address, the administrator has received the request.")}</p>
            <Link to="/connexion" className="btn auth-submit auth-ghost" style={{ marginTop: 24, textDecoration: "none" }}>{t("Retour à la connexion", "Back to sign-in")}</Link>
          </motion.div>
        )}
      </AnimatePresence>
    </Shell>
  );
}

/** Page opened from the email link: /#/nouveau-mot-de-passe?token=… (reset or first-time invitation). */
export function ResetWithLink({ token }: { token: string }) {
  const { t } = useApp();
  const { checkResetLink, resetWithLink } = useAuth();
  const go = useNavigate();
  const [info, setInfo] = useState<{ email: string; name: string; type: "reinit" | "invitation" } | null | undefined>(undefined);
  const [nw, setNw] = useState("");
  const [conf, setConf] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { checkResetLink(token).then(setInfo); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const strong = passwordChecks(nw).every((c) => c.ok);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (nw !== conf) return setErr(t("Les deux mots de passe ne correspondent pas.", "The two passwords do not match."));
    setBusy(true);
    const r = await resetWithLink(token, nw);
    setBusy(false);
    if (r.ok) return setDone(true);
    setErr(r.reason === "weak" ? t(`Mot de passe refusé : ${(r.errors ?? []).join(", ")}.`, "Password refused by the policy.")
      : r.reason === "invalid_link" ? t("Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.", "This link has expired or was already used. Ask for a new one.")
      : t("Le serveur ne répond pas.", "The server does not answer."));
  };
  return (
    <Shell>
      <Link to="/connexion" className="auth-back"><ArrowLeft size={16} />{t("Retour à la connexion", "Back to sign-in")}</Link>
      {info === undefined ? <p className="muted">{t("Vérification du lien…", "Checking the link…")}</p>
        : info === null ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <span className="ficon error lg" style={{ marginBottom: 20 }}><TriangleAlert size={24} /></span>
            <h1 className="auth-title">{t("Lien expiré ou déjà utilisé", "Link expired or already used")}</h1>
            <p className="muted">{t("Pour votre sécurité, un lien ne marche qu'une fois et pendant 30 minutes.", "For your safety, a link works once and for 30 minutes.")}</p>
            <Link to="/mot-de-passe-oublie" className="btn primary auth-submit" style={{ marginTop: 24, textDecoration: "none" }}>{t("Demander un nouveau lien", "Ask for a new link")}</Link>
          </motion.div>
        ) : done ? (
          <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
            <span className="ficon success lg" style={{ marginBottom: 20 }}><Check size={24} /></span>
            <h1 className="auth-title">{t("Mot de passe enregistré", "Password saved")}</h1>
            <p className="muted">{t(`Vous pouvez vous connecter avec ${info.email}. Un email de confirmation vous a été envoyé.`, `You can sign in with ${info.email}. A confirmation email was sent.`)}</p>
            <button className="btn primary auth-submit" style={{ marginTop: 24 }} onClick={() => go("/connexion", { replace: true })}>{t("Se connecter", "Sign in")}<ArrowRight size={18} /></button>
          </motion.div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <span className="ficon brand lg" style={{ marginBottom: 20 }}><KeyRound size={24} /></span>
            <h1 className="auth-title">{info.type === "invitation" ? t(`Bienvenue ${info.name}`, `Welcome ${info.name}`) : t("Nouveau mot de passe", "New password")}</h1>
            <p className="muted">{info.type === "invitation" ? t(`Choisissez le mot de passe de votre compte ${info.email}.`, `Choose the password of your account ${info.email}.`) : t(`Compte ${info.email}. Choisissez un mot de passe que vous n'avez jamais utilisé ici.`, `Account ${info.email}. Choose a password you never used here.`)}</p>
            <form onSubmit={submit} className="auth-fields">
              <input type="email" value={info.email} autoComplete="username" readOnly hidden />
              <PasswordInput label={t("Nouveau mot de passe", "New password")} value={nw} onChange={setNw} autoComplete="new-password" />
              <PasswordChecklist pw={nw} />
              <PasswordInput label={t("Confirmer", "Confirm")} value={conf} onChange={setConf} autoComplete="new-password" error={!!conf && conf !== nw} />
              {err && <div className="auth-alert error" role="alert"><X size={18} />{err}</div>}
              <button className="btn primary auth-submit" disabled={!strong || !conf || busy}>{busy ? t("Enregistrement…", "Saving…") : t("Enregistrer le mot de passe", "Save the password")}<ArrowRight size={18} /></button>
            </form>
          </motion.div>
        )}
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
  const { t, toast } = useApp();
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
    logLocal({ action: t("mot de passe changé", "password changed"), target: user.email, status: "ok" });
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
