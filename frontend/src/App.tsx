import { useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { DEMO } from "./api";
import Dashboard from "./pages/Dashboard";
import SyntheticLab from "./pages/SyntheticLab";
import Benchmark from "./pages/Benchmark";
import Explainability from "./pages/Explainability";
import Assistant from "./pages/Assistant";
import OpsBusiness from "./pages/OpsBusiness";

const NAV = [
  { to: "/dashboard", label: "Vue d'ensemble", group: "Données" },
  { to: "/lab", label: "Lab synthétique", group: "J1 · Diffusion" },
  { to: "/benchmark", label: "Benchmark", group: "J1 · Diffusion" },
  { to: "/alertes", label: "Analyse d'alerte", group: "J2 · Multi-LLM" },
  { to: "/assistant", label: "Assistant (chat)", group: "J2 · Multi-LLM" },
  { to: "/ops", label: "Exploitation et ROI", group: "Pilotage" },
];

export interface Outage {
  detector: boolean;
  llm: boolean;
}

export default function App() {
  const [outage, setOutage] = useState<Outage>({ detector: false, llm: false });
  const groups = [...new Set(NAV.map((n) => n.group))];
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">BS</span>
          <div>
            <strong>BankSynth AI</strong>
            <small>Fraude à l'ouverture de compte</small>
          </div>
        </div>
        <nav>
          {groups.map((g) => (
            <div key={g} className="nav-group">
              <div className="nav-group-title">{g}</div>
              {NAV.filter((n) => n.group === g).map((n) => (
                <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                  {n.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className={`status-dot ${outage.detector ? "down" : "up"}`}>Détecteur</div>
          <div className={`status-dot ${outage.llm ? "down" : "up"}`}>Assistant LLM</div>
          <small>{DEMO ? "Mode démonstration" : "Connecté à l'API"}</small>
          <small className="muted">Prototype académique — aucune décision automatique</small>
        </div>
      </aside>
      <main className="content">
        {(outage.detector || outage.llm) && (
          <div className="banner-degraded">
            Mode dégradé actif :{" "}
            {outage.detector && "détecteur indisponible, règles de secours appliquées. "}
            {outage.llm && "assistant LLM indisponible, explications remplacées par le top-5 SHAP brut."}
          </div>
        )}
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
  );
}
