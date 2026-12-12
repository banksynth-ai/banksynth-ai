import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity, BarChart3, Bell, ChevronRight, FlaskConical, Home, LayoutDashboard, MessagesSquare, Moon,
  ScanSearch, ScrollText, Search, Settings, ShieldCheck, Sun, TriangleAlert,
} from "lucide-react";
import { alerts, notifications } from "./demo/data";
import { Avatar, Toaster } from "./components/ui";
import CommandPalette from "./components/CommandPalette";
import Dashboard from "./pages/Dashboard";
import SyntheticLab from "./pages/SyntheticLab";
import Benchmark from "./pages/Benchmark";
import Explainability from "./pages/Explainability";
import Assistant from "./pages/Assistant";
import OpsBusiness from "./pages/OpsBusiness";
import Audit from "./pages/Audit";
import SettingsPage from "./pages/Settings";
import { useApp } from "./state";

const NAV = [
  { to: "/dashboard", label: "Tableau de bord", group: "Général", icon: LayoutDashboard },
  { to: "/alertes", label: "Alertes", group: "Analyse", icon: ScanSearch, count: true },
  { to: "/assistant", label: "Assistant", group: "Analyse", icon: MessagesSquare },
  { to: "/lab", label: "Lab synthétique", group: "Modèles", icon: FlaskConical },
  { to: "/benchmark", label: "Benchmark", group: "Modèles", icon: BarChart3 },
  { to: "/ops", label: "Exploitation et ROI", group: "Pilotage", icon: Activity },
  { to: "/audit", label: "Journal d'audit", group: "Pilotage", icon: ScrollText },
  { to: "/parametres", label: "Paramètres", group: "Pilotage", icon: Settings },
];

export interface Outage { detector: boolean; llm: boolean }

function readTheme(): "light" | "dark" {
  try { const t = localStorage.getItem("bs-theme"); if (t === "light" || t === "dark") return t; } catch { /* no storage */ }
  return "light";
}

export default function App() {
  const [outage, setOutage] = useState<Outage>({ detector: false, llm: false });
  const [theme, setTheme] = useState<"light" | "dark">(readTheme);
  const [palette, setPalette] = useState(false);
  const [bell, setBell] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { decisions } = useApp();
  const current = NAV.find((n) => location.pathname.startsWith(n.to));
  const pending = alerts.filter((a) => !decisions[a.case_id]).length;
  const toggleTheme = useCallback(() => setTheme((t) => (t === "dark" ? "light" : "dark")), []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("bs-theme", theme); } catch { /* ignore */ }
  }, [theme]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); } };
    const out = (e: MouseEvent) => { if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBell(false); };
    window.addEventListener("keydown", k); window.addEventListener("mousedown", out);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("mousedown", out); };
  }, []);

  const groups = [...new Set(NAV.map((n) => n.group))];
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo"><span className="logo-mark"><ShieldCheck size={18} /></span>BankSynth AI</div>
        <button className="input sm side-search" onClick={() => setPalette(true)} style={{ cursor: "pointer" }} aria-label="Recherche rapide">
          <Search size={18} /><span style={{ flex: 1, textAlign: "left" }}>Rechercher</span><span className="kbd">Ctrl K</span>
        </button>
        <nav className="nav" aria-label="Navigation principale">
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
        <div className="side-card">
          <h4>Résultats J2 en attente</h4>
          <p className="muted t-sm">5 stratégies × 30 cas × 3 passages sur Ollama. Les chiffres s'afficheront dans Benchmark.</p>
          <NavLink to="/benchmark" className="btn sm" style={{ marginTop: 12, width: "100%", textDecoration: "none" }}>Voir le protocole</NavLink>
        </div>
        <div className="user">
          <Avatar name="Malek Khelil" tone="brand" />
          <div style={{ minWidth: 0 }}><b>Malek K.</b><span>Analyste fraude</span></div>
        </div>
      </aside>

      <div className="main">
        <header className="header">
          <div className="crumbs"><Home size={18} /><ChevronRight size={16} /><span>{current?.group}</span><ChevronRight size={16} /><b>{current?.label}</b></div>
          <div className="spacer" />
          {outage.detector || outage.llm ? <span className="badge error"><i className="dot" />Mode dégradé</span> : <span className="badge success"><i className="dot" />Tous les services opérationnels</span>}
          <span className="badge warning" title="Les écrans utilisent des données d'exemple tant que l'API n'est pas branchée">Données d'exemple</span>
          <div className="bell" ref={bellRef} style={{ position: "relative" }}>
            <button className="btn ghost icon" aria-label="Notifications" onClick={() => setBell((b) => !b)}><Bell size={20} /></button>
            <span className="pip" />
            <AnimatePresence>
              {bell && (
                <motion.div className="popover" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
                  <div className="popover-head"><h3>Notifications</h3><span className="badge brand">{notifications.filter((n) => n.unread).length} nouvelles</span></div>
                  {notifications.map((n) => (
                    <div className="notif" key={n.title}>
                      {n.unread ? <span className="unread" /> : <span style={{ width: 8 }} />}
                      <div><b style={{ fontSize: 14 }}>{n.title}</b><p className="muted t-sm">{n.body}</p><span className="t-xs muted">{n.when}</span></div>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <button className="btn ghost icon" onClick={toggleTheme} aria-label={theme === "dark" ? "Thème clair" : "Thème sombre"}>
            {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </header>

        {(outage.detector || outage.llm) && (
          <div className="banner" role="status">
            <TriangleAlert size={20} />
            {outage.detector && "Détecteur indisponible : les règles de secours s'appliquent. "}
            {outage.llm && "Assistant indisponible : les alertes s'affichent avec leur top-5 SHAP brut."}
          </div>
        )}

        <main className="content">
          <AnimatePresence mode="wait">
            <Routes location={location} key={location.pathname}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/alertes" element={<Explainability outage={outage} />} />
              <Route path="/assistant" element={<Assistant outage={outage} />} />
              <Route path="/lab" element={<SyntheticLab />} />
              <Route path="/benchmark" element={<Benchmark />} />
              <Route path="/ops" element={<OpsBusiness outage={outage} setOutage={setOutage} />} />
              <Route path="/audit" element={<Audit />} />
              <Route path="/parametres" element={<SettingsPage theme={theme} setTheme={setTheme} />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </AnimatePresence>
        </main>
      </div>

      <AnimatePresence>{palette && <CommandPalette nav={NAV} onClose={() => setPalette(false)} toggleTheme={toggleTheme} />}</AnimatePresence>
      <Toaster />
    </div>
  );
}
