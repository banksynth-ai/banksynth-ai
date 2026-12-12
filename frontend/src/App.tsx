import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Activity, AlertTriangle, BarChart3, FlaskConical, LayoutDashboard, MessagesSquare, Moon, ScanSearch, ShieldCheck, Sun } from "lucide-react";
import { DEMO } from "./api";
import Dashboard from "./pages/Dashboard";
import SyntheticLab from "./pages/SyntheticLab";
import Benchmark from "./pages/Benchmark";
import Explainability from "./pages/Explainability";
import Assistant from "./pages/Assistant";
import OpsBusiness from "./pages/OpsBusiness";

const NAV = [
  { to: "/dashboard", label: "Vue d'ensemble", group: "Données", icon: LayoutDashboard },
  { to: "/lab", label: "Lab synthétique", group: "J1 · Génération", icon: FlaskConical },
  { to: "/benchmark", label: "Benchmark", group: "J1 · Génération", icon: BarChart3 },
  { to: "/alertes", label: "Analyse d'alerte", group: "J2 · Assistant", icon: ScanSearch },
  { to: "/assistant", label: "Assistant", group: "J2 · Assistant", icon: MessagesSquare },
  { to: "/ops", label: "Exploitation et ROI", group: "Pilotage", icon: Activity },
];

export interface Outage {
  detector: boolean;
  llm: boolean;
}

function readTheme(): "light" | "dark" {
  try {
    const t = localStorage.getItem("bs-theme");
    if (t === "light" || t === "dark") return t;
  } catch { /* storage unavailable */ }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function App() {
  const [outage, setOutage] = useState<Outage>({ detector: false, llm: false });
  const [theme, setTheme] = useState<"light" | "dark">(readTheme);
  const location = useLocation();
  const groups = [...new Set(NAV.map((n) => n.group))];
  const current = NAV.find((n) => location.pathname.startsWith(n.to));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("bs-theme", theme); } catch { /* ignore */ }
  }, [theme]);

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><ShieldCheck size={18} /></span>
          <div>
            <strong>BankSynth AI</strong>
            <small>Console analyste fraude</small>
          </div>
        </div>
        <nav aria-label="Navigation principale">
          {groups.map((g) => (
            <div key={g} className="nav-group">
              <div className="nav-group-title">{g}</div>
              {NAV.filter((n) => n.group === g).map((n) => (
                <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                  <n.icon size={17} strokeWidth={1.8} />
                  {n.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          Prototype académique. Aucune décision automatique : l'analyste décide toujours.
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <span className="crumb">{current?.group} / <b>{current?.label}</b></span>
          <div className="topbar-right">
            <span className={`status-pill ${outage.detector ? "down" : ""}`} title="Détecteur LightGBM"><i />Détecteur</span>
            <span className={`status-pill ${outage.llm ? "down" : ""}`} title="Qwen2.5 1.5B et Mistral 7B via Ollama"><i />Assistant LLM</span>
            {DEMO && <span className="status-pill demo" title="Les écrans utilisent des données d'exemple tant que l'API n'est pas branchée">Données d'exemple</span>}
            <button className="icon-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label={theme === "dark" ? "Passer en thème clair" : "Passer en thème sombre"}>
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        {(outage.detector || outage.llm) && (
          <div className="banner-degraded" role="status">
            <AlertTriangle size={18} />
            <span>
              Mode dégradé.{" "}
              {outage.detector && "Détecteur indisponible : les règles de secours s'appliquent. "}
              {outage.llm && "Assistant indisponible : les alertes s'affichent avec leur top-5 SHAP brut."}
            </span>
          </div>
        )}

        <main className="content">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/lab" element={<SyntheticLab />} />
            <Route path="/benchmark" element={<Benchmark />} />
            <Route path="/alertes" element={<Explainability outage={outage} />} />
            <Route path="/assistant" element={<Assistant outage={outage} />} />
            <Route path="/ops" element={<OpsBusiness outage={outage} setOutage={setOutage} />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
