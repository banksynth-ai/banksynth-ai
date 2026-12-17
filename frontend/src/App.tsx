import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ROLES, useAuth } from "./auth";
import type { Page as PageKey } from "./auth";
import Landing from "./pages/Landing";
import { ChangePassword, ForgotPassword, Login, ResetWithLink } from "./pages/Auth";
import Admin from "./pages/Admin";
import Profile from "./pages/Profile";
import Complaints from "./pages/Complaints";
import Escalations from "./pages/Escalations";
import Announcements from "./pages/Announcements";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity, BarChart3, Bell, ChevronRight, Download, FlaskConical, Home, Keyboard, Languages,
  LayoutDashboard, LockKeyhole, LogOut, MessagesSquare, Moon, PanelLeftClose, PanelLeftOpen, Power, ScanSearch, ScrollText, Search, Settings,
  Megaphone, MessageSquareWarning, TrendingUp, ShieldAlert, ShieldCheck, Sun, TriangleAlert, UserCog, UserRound, Wrench,
} from "lucide-react";
import { alerts } from "./demo/data";
import { useSupervision } from "./live";
import { DEMO, getAlerts } from "./api";
import type { Alert } from "./types";
import { Avatar, Badge, downloadCsv, FeaturedIcon, Toaster } from "./components/ui";
import CommandPalette from "./components/CommandPalette";
import RoleHome from "./pages/Homes";
import SyntheticLab from "./pages/SyntheticLab";
import Benchmark from "./pages/Benchmark";
import Explainability from "./pages/Explainability";
import Assistant from "./pages/Assistant";
import OpsBusiness from "./pages/OpsBusiness";
import Audit from "./pages/Audit";
import SettingsPage from "./pages/Settings";
import { useApp } from "./state";

export interface Outage { detector: boolean; llm: boolean }

function readTheme(): "light" | "dark" {
  try { const t = localStorage.getItem("bs-theme"); if (t === "light" || t === "dark") return t; } catch { /* no storage */ }
  return "light";
}
function readSide(): boolean {
  try { return localStorage.getItem("bs-side") !== "0"; } catch { return true; }
}

/** Small dropdown that closes on outside click. */
function Menu({ button, children, open, setOpen, width = 320 }: { button: ReactNode; children: ReactNode; open: boolean; setOpen: (v: boolean) => void; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const out = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("mousedown", out);
    return () => window.removeEventListener("mousedown", out);
  }, [setOpen]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      {button}
      <AnimatePresence>
        {open && (
          <motion.div className="popover" style={{ width }} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Public pages and the sign-in wall in front of the console. */
export default function App() {
  const { ready } = useAuth();
  if (!ready) return null;
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/connexion" element={<Login />} />
      <Route path="/mot-de-passe-oublie" element={<ForgotPassword />} />
      <Route path="/nouveau-mot-de-passe" element={<NewPassword />} />
      <Route path="*" element={<RequireAuth><Console /></RequireAuth>} />
    </Routes>
  );
}

/** The email link carries ?token=… ; without it, this is the forced change after a temporary password. */
function NewPassword() {
  const token = new URLSearchParams(useLocation().search).get("token");
  return token ? <ResetWithLink token={token} /> : <RequireAuth allowTemp><ChangePassword /></RequireAuth>;
}

function RequireAuth({ children, allowTemp }: { children: ReactNode; allowTemp?: boolean }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (!user) return <Navigate to={`/connexion?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (user.mustChange && !allowTemp) return <Navigate to="/nouveau-mot-de-passe" replace />;
  return <>{children}</>;
}

function Denied() {
  const { t, lang } = useApp();
  const { user } = useAuth();
  const go = useNavigate();
  return (
    <div className="denied">
      <FeaturedIcon icon={LockKeyhole} tone="warning" size="lg" />
      <h1>{t("Accès réservé", "Restricted access")}</h1>
      <p className="muted">{t(`Cette page n'est pas ouverte au rôle ${user ? ROLES[user.role].fr : ""}. Les droits sont attribués par l'administrateur.`, `This page is not open to the ${user ? ROLES[user.role].en : ""} role. Rights are granted by the administrator.`)}</p>
      <button className="btn primary" onClick={() => go("/dashboard")}>{t("Retour au tableau de bord", "Back to the dashboard")}</button>
      <span className="t-xs muted">{lang === "fr" ? "Tentative tracée dans le journal d'audit." : "Attempt logged in the audit trail."}</span>
    </div>
  );
}

function Console() {
  const { t, lang, setLang, notices, readAll, readOne, decisions, toast, log } = useApp();
  const { user, sees, logout } = useAuth();
  const [outage, setOutage] = useState<Outage>({ detector: false, llm: false });
  // API mode: the degraded-mode banner follows the real state of the services (GET /health).
  const supervision = useSupervision(false);
  const health = supervision?.health;
  useEffect(() => {
    if (health) setOutage({ detector: health.services.detecteur.etat !== "ok", llm: health.services.llm.etat !== "ok" });
  }, [health]);
  const [theme, setTheme] = useState<"light" | "dark">(readTheme);
  const [side, setSide] = useState<boolean>(readSide);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [menu, setMenu] = useState<"" | "bell" | "tools" | "user">("");
  const location = useLocation();
  const go = useNavigate();

  const ALL_NAV: { to: string; page: PageKey; label: string; group: string; icon: typeof Home; count?: boolean }[] = [
    { page: "dashboard", to: "/dashboard", label: t("Tableau de bord", "Dashboard"), group: t("Général", "General"), icon: LayoutDashboard },
    { page: "alertes", to: "/alertes", label: t("Alertes", "Alerts"), group: t("Analyse", "Analysis"), icon: ScanSearch, count: true },
    { page: "escalades", to: "/escalades", label: t("Escalades", "Escalations"), group: t("Analyse", "Analysis"), icon: ShieldAlert },
    { page: "reclamations", to: "/reclamations", label: t("Réclamations", "Complaints"), group: t("Analyse", "Analysis"), icon: MessageSquareWarning },
    { page: "assistant", to: "/assistant", label: t("Assistant", "Assistant"), group: t("Analyse", "Analysis"), icon: MessagesSquare },
    { page: "lab", to: "/lab", label: t("Lab synthétique", "Synthetic lab"), group: t("Modèles", "Models"), icon: FlaskConical },
    { page: "benchmark", to: "/benchmark", label: "Benchmark", group: t("Modèles", "Models"), icon: BarChart3 },
    { page: "systeme", to: "/systeme", label: t("Supervision système", "System monitoring"), group: t("Pilotage", "Operations"), icon: Activity },
    { page: "ops", to: "/ops", label: t("Pilotage et ROI", "Performance & ROI"), group: t("Pilotage", "Operations"), icon: TrendingUp },
    { page: "audit", to: "/audit", label: t("Journal d'audit", "Audit log"), group: t("Pilotage", "Operations"), icon: ScrollText },
    { page: "parametres", to: "/parametres", label: t("Paramètres", "Settings"), group: t("Pilotage", "Operations"), icon: Settings },
    { page: "annonces", to: "/annonces", label: t("Annonces", "Announcements"), group: t("Pilotage", "Operations"), icon: Megaphone },
    { page: "admin", to: "/admin", label: t("Administration", "Administration"), group: t("Pilotage", "Operations"), icon: UserCog },
    { page: "profil", to: "/profil", label: t("Mon profil", "My profile"), group: t("Compte", "Account"), icon: UserRound },
  ];
  // Each role only sees its own pages in the menu, the search palette and the router.
  const NAV = ALL_NAV.filter((n) => sees(n.page) && n.page !== "profil");
  const current = ALL_NAV.find((n) => location.pathname.startsWith(n.to));
  const guard = (page: PageKey, el: ReactNode) => (sees(page) ? el : <Denied />);
  useEffect(() => {
    if (current && !sees(current.page)) log({ action: t("accès refusé", "access denied"), target: current.to, status: "refusé" });
  }, [current?.page]); // eslint-disable-line react-hooks/exhaustive-deps
  // API mode: the badge counts the real alerts stored in PostgreSQL, not the demo set.
  const [live, setLive] = useState<Alert[] | null>(null);
  useEffect(() => {
    if (DEMO) return;
    const load = () => getAlerts().then(setLive).catch(() => undefined);
    load();
    const id = window.setInterval(load, 30_000);
    return () => window.clearInterval(id);
  }, []);
  const pending = (live ?? (DEMO ? alerts : [])).filter((a) => !decisions[a.case_id]).length;
  const unread = notices.filter((n) => n.unread).length;
  const toggleTheme = useCallback(() => setTheme((x) => (x === "dark" ? "light" : "dark")), []);
  const toggleSide = useCallback(() => setSide((x) => !x), []);
  const toggleLang = useCallback(() => setLang(lang === "fr" ? "en" : "fr"), [lang, setLang]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("bs-theme", theme); } catch { /* ignore */ }
  }, [theme]);
  useEffect(() => { try { localStorage.setItem("bs-side", side ? "1" : "0"); } catch { /* ignore */ } }, [side]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSide(); }
      if (!typing && e.key === "?") setHelp((h) => !h);
      if (e.key === "Escape") { setHelp(false); setMenu(""); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [toggleSide]);

  const exportAlerts = () => {
    downloadCsv("alertes.csv", (live ?? (DEMO ? alerts : [])).map((a) => ({ id: a.case_id, score: a.score, categorie: a.category, critique: !!a.critical, decision: decisions[a.case_id] ?? "" })));
    log({ action: t("export des alertes (CSV)", "alerts export (CSV)"), target: "alertes", status: "info" });
    toast({ tone: "success", title: t("Export prêt", "Export ready"), body: t("alertes.csv a été téléchargé.", "alertes.csv has been downloaded.") });
    setMenu("");
  };

  const groups = [...new Set(NAV.map((n) => n.group))];
  return (
    <div className={`app ${side ? "" : "no-side"}`}>
      <AnimatePresence initial={false}>
        {side && (
          <motion.aside className="sidebar" initial={{ x: -280, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -280, opacity: 0 }} transition={{ duration: 0.2, ease: "easeOut" }}>
            <div className="row" style={{ justifyContent: "space-between", paddingRight: 4 }}>
              <div className="logo"><span className="logo-mark"><ShieldCheck size={18} /></span>BankSynth AI</div>
              <button className="btn ghost icon sm" onClick={toggleSide} aria-label={t("Masquer le menu", "Hide menu")} title="Ctrl B"><PanelLeftClose size={18} /></button>
            </div>
            <button className="input sm side-search" onClick={() => setPalette(true)} style={{ cursor: "pointer" }} aria-label={t("Recherche rapide", "Quick search")}>
              <Search size={18} /><span style={{ flex: 1, textAlign: "left" }}>{t("Rechercher", "Search")}</span><span className="kbd">Ctrl K</span>
            </button>
            <nav className="nav" aria-label={t("Navigation principale", "Main navigation")}>
              {groups.map((g) => (
                <div key={g}>
                  <div className="nav-title">{g}</div>
                  {NAV.filter((n) => n.group === g).map((n) => (
                    <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? "active" : "")}>
                      <n.icon size={20} strokeWidth={1.8} />{n.label}
                      {n.count && <span className="count">{pending}</span>}
                    </NavLink>
                  ))}
                </div>
              ))}
            </nav>
            {user && (
              <div className="user-chip">
                <button className="user-chip-main" onClick={() => go("/profil")} aria-label={t("Mon profil", "My profile")}>
                  <Avatar name={user.name} size="sm" tone="brand" src={user.photo} />
                  <span className="who"><b>{user.name}</b><small>{ROLES[user.role][lang]}</small></span>
                </button>
                <button className="btn ghost icon sm" aria-label={t("Se déconnecter", "Sign out")} title={t("Se déconnecter", "Sign out")}
                  onClick={() => { log({ action: t("déconnexion", "sign-out"), target: user.email, status: "info" }); logout(); }}><LogOut size={16} /></button>
              </div>
            )}
          </motion.aside>
        )}
      </AnimatePresence>

      <div className="main">
        <header className="header">
          {!side && <button className="btn ghost icon" onClick={toggleSide} aria-label={t("Afficher le menu", "Show menu")} title="Ctrl B"><PanelLeftOpen size={20} /></button>}
          <div className="crumbs"><Home size={18} /><ChevronRight size={16} /><span>{current?.group}</span><ChevronRight size={16} /><b>{current?.label}</b></div>
          <div className="spacer" />
          {outage.detector || outage.llm
            ? <span className="badge error"><i className="dot" />{t("Mode dégradé", "Degraded mode")}</span>
            : <span className="badge success hide-sm"><i className="dot" />{t("Services opérationnels", "All systems operational")}</span>}
          {DEMO
            ? <span className="badge warning hide-sm" title={t("Données d'exemple tant que l'API n'est pas branchée", "Example data until the API is connected")}>{t("Données d'exemple", "Example data")}</span>
            : <span className="badge success hide-sm" title={t("Alertes du détecteur sur les données BAF, stockées dans PostgreSQL", "Detector alerts on BAF data, stored in PostgreSQL")}>{t("Données BAF · API", "BAF data · API")}</span>}

          <button className="btn ghost sm" onClick={toggleLang} aria-label={t("Changer de langue", "Change language")}><Languages size={18} />{lang.toUpperCase()}</button>

          <Menu open={menu === "tools"} setOpen={(v) => setMenu(v ? "tools" : "")} width={280}
            button={<button className="btn ghost icon" aria-label={t("Outils", "Tools")} onClick={() => setMenu(menu === "tools" ? "" : "tools")}><Wrench size={20} /></button>}>
            <div className="popover-head"><h3>{t("Outils", "Tools")}</h3></div>
            <button className="menu-item" onClick={exportAlerts}><Download size={16} />{t("Exporter les alertes (CSV)", "Export alerts (CSV)")}</button>
            <button className="menu-item" onClick={() => { setPalette(true); setMenu(""); }}><Search size={16} />{t("Recherche rapide", "Quick search")}<span className="kbd" style={{ marginLeft: "auto" }}>Ctrl K</span></button>
            {sees("systeme") && <button className="menu-item" onClick={() => { go("/systeme"); setMenu(""); }}><Power size={16} />{t("Simuler une panne", "Simulate an outage")}</button>}
            <button className="menu-item" onClick={() => { go("/audit"); setMenu(""); }}><ScrollText size={16} />{t("Ouvrir le journal d'audit", "Open the audit log")}</button>
            <button className="menu-item" onClick={() => { toggleTheme(); setMenu(""); }}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}{t("Changer de thème", "Switch theme")}</button>
            <button className="menu-item" onClick={() => { setHelp(true); setMenu(""); }}><Keyboard size={16} />{t("Raccourcis clavier", "Keyboard shortcuts")}<span className="kbd" style={{ marginLeft: "auto" }}>?</span></button>
          </Menu>

          <Menu open={menu === "bell"} setOpen={(v) => setMenu(v ? "bell" : "")} width={380}
            button={
              <button className="btn ghost icon bell" aria-label={t(`Notifications, ${unread} non lues`, `Notifications, ${unread} unread`)} onClick={() => setMenu(menu === "bell" ? "" : "bell")}>
                <Bell size={20} />{unread > 0 && <span className="bell-count">{unread}</span>}
              </button>
            }>
            <div className="popover-head">
              <h3>Notifications</h3>
              <button className="btn ghost sm" onClick={readAll} disabled={!unread}>{t("Tout marquer comme lu", "Mark all as read")}</button>
            </div>
            <div style={{ maxHeight: 380, overflowY: "auto" }}>
              {notices.length === 0 && <p className="muted t-sm" style={{ padding: 20 }}>{t("Aucune notification.", "No notifications.")}</p>}
              {notices.map((n) => (
                <button key={n.id} className="notif" onClick={() => { readOne(n.id); if (n.to) go(n.to); setMenu(""); }}>
                  {n.unread ? <span className="unread" /> : <span style={{ width: 8 }} />}
                  <div style={{ textAlign: "left" }}>
                    <b style={{ fontSize: 14 }}>{lang === "en" && n.en ? n.en.title : n.title}</b>
                    <p className="muted t-sm">{lang === "en" && n.en ? n.en.body : n.body}</p>
                    <span className="t-xs muted">{n.when}</span>
                  </div>
                </button>
              ))}
            </div>
          </Menu>

          <button className="btn ghost icon" onClick={toggleTheme} aria-label={theme === "dark" ? t("Thème clair", "Light theme") : t("Thème sombre", "Dark theme")}>
            {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
          </button>

          {user && (
            <Menu open={menu === "user"} setOpen={(v) => setMenu(v ? "user" : "")} width={260}
              button={<button className="btn ghost icon" style={{ width: "auto", padding: 2 }} aria-label={t("Compte", "Account")} onClick={() => setMenu(menu === "user" ? "" : "user")}><Avatar name={user.name} size="sm" tone="brand" src={user.photo} /></button>}>
              <div className="popover-head" style={{ display: "grid", gap: 4 }}>
                <b>{user.name}</b><span className="t-xs muted">{user.email}</span>
                <span><Badge tone={ROLES[user.role].tone} dot>{ROLES[user.role][lang]}</Badge></span>
              </div>
              <button className="menu-item" onClick={() => { go("/profil"); setMenu(""); }}><UserRound size={16} />{t("Mon profil", "My profile")}</button>
              {sees("admin") && <button className="menu-item" onClick={() => { go("/admin"); setMenu(""); }}><UserCog size={16} />{t("Administration", "Administration")}</button>}
              <button className="menu-item" onClick={() => { go("/"); setMenu(""); }}><Home size={16} />{t("Page d'accueil", "Home page")}</button>
              <button className="menu-item" onClick={() => { log({ action: t("déconnexion", "sign-out"), target: user.email, status: "info" }); logout(); }}><LogOut size={16} />{t("Se déconnecter", "Sign out")}</button>
            </Menu>
          )}
        </header>

        {(outage.detector || outage.llm) && (
          <div className="banner" role="status">
            <TriangleAlert size={20} />
            {outage.detector && t("Détecteur indisponible : les règles de secours s'appliquent. ", "Detector unavailable: fallback rules apply. ")}
            {outage.llm && t("Assistant indisponible : les alertes s'affichent avec leur top-5 SHAP brut.", "Assistant unavailable: alerts show their raw SHAP top-5.")}
          </div>
        )}

        <main className="content">
          <AnimatePresence mode="wait">
            <Routes location={location} key={location.pathname}>
              <Route path="/dashboard" element={<RoleHome outage={outage} />} />
              <Route path="/systeme" element={guard("systeme", <OpsBusiness outage={outage} setOutage={setOutage} mode="system" />)} />
              <Route path="/alertes" element={guard("alertes", <Explainability outage={outage} />)} />
              <Route path="/assistant" element={guard("assistant", <Assistant outage={outage} />)} />
              <Route path="/lab" element={guard("lab", <SyntheticLab />)} />
              <Route path="/benchmark" element={guard("benchmark", <Benchmark />)} />
              <Route path="/ops" element={guard("ops", <OpsBusiness outage={outage} setOutage={setOutage} />)} />
              <Route path="/audit" element={guard("audit", <Audit />)} />
              <Route path="/parametres" element={guard("parametres", <SettingsPage theme={theme} setTheme={setTheme} />)} />
              <Route path="/admin" element={guard("admin", <Admin />)} />
              <Route path="/escalades" element={guard("escalades", <Escalations />)} />
              <Route path="/reclamations" element={guard("reclamations", <Complaints />)} />
              <Route path="/annonces" element={guard("annonces", <Announcements />)} />
              <Route path="/profil" element={<Profile theme={theme} setTheme={setTheme} />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </AnimatePresence>
        </main>
      </div>

      <AnimatePresence>{palette && <CommandPalette nav={NAV} onClose={() => setPalette(false)} toggleTheme={toggleTheme} />}</AnimatePresence>
      <AnimatePresence>
        {help && (
          <motion.div className="scrim" onClick={() => setHelp(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="palette" style={{ padding: 24 }} onClick={(e) => e.stopPropagation()} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
              <h2 style={{ marginBottom: 16 }}>{t("Raccourcis clavier", "Keyboard shortcuts")}</h2>
              <dl className="kv">
                {[["Ctrl K", t("Recherche rapide", "Quick search")], ["Ctrl B", t("Afficher ou masquer le menu", "Show or hide the menu")], ["↑ ↓", t("Changer d'alerte", "Move between alerts")],
                  ["Entrée", t("Expliquer l'alerte", "Explain the alert")], ["?", t("Cette aide", "This help")], [t("Échap", "Esc"), t("Fermer", "Close")]].map(([k, v]) => (
                  <div key={k} style={{ display: "contents" }}><dt>{v}</dt><dd><span className="kbd">{k}</span></dd></div>
                ))}
              </dl>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <Toaster />
    </div>
  );
}
