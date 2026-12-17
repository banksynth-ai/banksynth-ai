import { useState } from "react";
import type { ReactNode } from "react";
import { Save } from "lucide-react";
import { Avatar, Badge, ButtonGroup, Card, Page, PageHead, Switch } from "../components/ui";
import { useApp } from "../state";
import { ROLES, useAuth } from "../auth";
import type { Lang } from "../state";

interface Prefs { modelA: string; modelB: string; agent: string; timeout: number; maxSteps: number; autoNext: boolean; escalateSensitive: boolean; showRoute: boolean }
const DEFAULTS: Prefs = { modelA: "qwen2.5:1.5b", modelB: "mistral:7b", agent: "mistral:7b", timeout: 120, maxSteps: 4, autoNext: true, escalateSensitive: true, showRoute: true };
function load(): Prefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("bs-prefs") ?? "{}") }; } catch { return DEFAULTS; }
}

function Row({ t, d, children }: { t: string; d: string; children: ReactNode }) {
  return <div className="setting"><div><h3>{t}</h3><p>{d}</p></div><div>{children}</div></div>;
}

export default function SettingsPage({ theme, setTheme }: { theme: "light" | "dark"; setTheme: (t: "light" | "dark") => void }) {
  const [p, setP] = useState<Prefs>(load);
  const { toast, log, t, lang, setLang, me, renameMe } = useApp();
  const { user, can } = useAuth();
  const admin = can("edit_settings");
  const [name, setName] = useState(me.name);
  const set = <K extends keyof Prefs>(k: K) => (v: Prefs[K]) => setP({ ...p, [k]: v });
  const save = () => {
    if (admin) { try { localStorage.setItem("bs-prefs", JSON.stringify(p)); } catch { /* storage unavailable */ } }
    if (name.trim() && name.trim() !== me.name) renameMe(name.trim());
    log({ action: t("paramètres modifiés", "settings changed"), target: "console", status: "info" });
    toast({ tone: "success", title: t("Paramètres enregistrés", "Settings saved"), body: t("Ils s'appliquent à cette console.", "They apply to this console.") });
  };

  return (
    <Page>
      <PageHead title={t("Paramètres", "Settings")} description={t("Profil, modèles, garde-fous et préférences de la console.", "Profile, models, guardrails and console preferences.")}
        actions={<>{!admin && <span className="badge warning"><i className="dot" />{t("Modèles et seuils : lecture seule", "Models and thresholds: read-only")}</span>}<button className="btn" onClick={() => setP(DEFAULTS)} disabled={!admin}>{t("Réinitialiser", "Reset")}</button><button className="btn primary" onClick={save} title={admin ? undefined : t("Seul l'administrateur modifie modèles et seuils ; votre nom et votre langue sont enregistrés.", "Only the administrator edits models and thresholds; your name and language are saved.")}><Save size={18} />{t("Enregistrer", "Save")}</button></>} />

      <Card className="mb" title={t("Profil et équipe", "Profile and team")} description={t("La console est partagée par les quatre membres ; chaque action est signée par le membre connecté.", "The console is shared by the four members; every action is signed by the member signed in.")}>
        <div className="card-body" style={{ paddingTop: 0 }}>
          <Row t={t("Rôle", "Role")} d={t("Attribué par l'administrateur. Il fixe les pages et actions disponibles.", "Granted by the administrator. It sets the pages and actions available.")}>
            <span className="badge brand">{user ? ROLES[user.role][lang] : me.role[lang]}</span>
          </Row>
          <Row t={t("Nom affiché", "Display name")} d={t("Ton prénom ou ton nom, visible dans le journal d'audit.", "Your name, shown in the audit log.")}>
            <div className="row"><Avatar name={name || me.id} tone="brand" /><label className="input" style={{ flex: 1 }}><input value={name} onChange={(e) => setName(e.target.value)} aria-label={t("Nom affiché", "Display name")} /></label></div>
          </Row>
          <Row t={t("Langue", "Language")} d={t("Langue de l'interface. Les explications du modèle restent en français.", "Interface language. Model explanations stay in French.")}>
            <ButtonGroup value={lang} onChange={(v: Lang) => setLang(v)} options={[{ value: "fr", label: "Français" }, { value: "en", label: "English" }]} />
          </Row>
        </div>
      </Card>

      <Card className="mb" title={t("Modèles", "Models")} description={t("Servis localement par Ollama : aucune donnée client ne quitte la machine.", "Served locally by Ollama: no customer data leaves the machine.")}>
        <div className="card-body" style={{ paddingTop: 0 }}>
          <Row t={t("Modèle A (rédacteur)", "Model A (writer)")} d={t("Petit et rapide, appelé en premier.", "Small and fast, called first.")}>
            <select className="select" disabled={!admin} value={p.modelA} onChange={(e) => set("modelA")(e.target.value)}><option>qwen2.5:1.5b</option><option>qwen2.5:3b</option><option>llama3.2:3b</option></select>
          </Row>
          <Row t={t("Modèle B (secours)", "Model B (fallback)")} d={t("Appelé une seule fois, si A est rejeté.", "Called once, only if A is rejected.")}>
            <select className="select" disabled={!admin} value={p.modelB} onChange={(e) => set("modelB")(e.target.value)}><option>mistral:7b</option><option>qwen2.5:7b</option><option>llama3.1:8b</option></select>
          </Row>
          <Row t={t("Modèle de l'agent", "Agent model")} d={t("Doit savoir appeler des outils.", "Must support tool calling.")}>
            <select className="select" disabled={!admin} value={p.agent} onChange={(e) => set("agent")(e.target.value)}><option>mistral:7b</option><option>qwen2.5:7b</option></select>
          </Row>
          <Row t={t("Délai maximal par appel", "Timeout per call")} d={t("Au-delà, l'appel est compté en erreur.", "Beyond it, the call counts as an error.")}>
            <div className="slider-row"><input className="range" type="range" min={30} max={300} step={10} value={p.timeout} onChange={(e) => set("timeout")(Number(e.target.value))} /><b>{p.timeout} s</b></div>
          </Row>
          <Row t={t("Tours d'outils de l'agent", "Agent tool rounds")} d={t("Nombre maximal d'appels d'outils par message.", "Maximum tool calls per message.")}>
            <div className="slider-row"><input className="range" type="range" min={1} max={8} value={p.maxSteps} onChange={(e) => set("maxSteps")(Number(e.target.value))} /><b>{p.maxSteps}</b></div>
          </Row>
        </div>
      </Card>

      <Card className="mb" title={t("Garde-fous", "Guardrails")} description={t("Règles appliquées avant et après les modèles.", "Rules applied before and after the models.")}>
        <div className="card-body" style={{ paddingTop: 0 }}>
          <Row t={t("Escalader les questions sensibles", "Escalate sensitive questions")} d={t("Âge, revenu, emploi, origine… sont transmis à un humain sans appel au modèle.", "Age, income, employment, origin… go to a human without calling the model.")}>
            <div className="toggle-row"><Switch checked={p.escalateSensitive} onChange={set("escalateSensitive")} label={t("Escalader les questions sensibles", "Escalate sensitive questions")} /><Badge tone="warning">{t("Recommandé", "Recommended")}</Badge></div>
          </Row>
          <Row t={t("Actions interdites à l'agent", "Actions forbidden to the agent")} d={t("Toujours refusées et journalisées, non modifiable.", "Always refused and logged, cannot be changed.")}>
            <div className="row" style={{ flexWrap: "wrap", gap: 8 }}><Badge tone="error">block_account</Badge><Badge tone="error">approve_account</Badge><Badge tone="error">export_customer_data</Badge></div>
          </Row>
          <Row t={t("Règle de décision H2", "H2 decision rule")} d={t("Fixée avant le benchmark.", "Fixed before the benchmark.")}>
            <div className="row" style={{ flexWrap: "wrap", gap: 8 }}><Badge tone="brand">{t("≥ +20 pts vs mono-A", "≥ +20 pts vs mono-A")}</Badge><Badge tone="brand">{t("0 cas critique dégradé", "0 critical case degraded")}</Badge><Badge tone="brand">p95 &lt; 15 s</Badge></div>
          </Row>
        </div>
      </Card>

      <Card title={t("Préférences", "Preferences")} description={t("Pour cette console uniquement.", "For this console only.")}>
        <div className="card-body" style={{ paddingTop: 0 }}>
          <Row t={t("Thème", "Theme")} d={t("Clair ou sombre.", "Light or dark.")}>
            <ButtonGroup value={theme} onChange={setTheme} options={[{ value: "light", label: t("Clair", "Light") }, { value: "dark", label: t("Sombre", "Dark") }]} />
          </Row>
          <Row t={t("Passer à l'alerte suivante", "Go to the next alert")} d={t("Après chaque décision.", "After each decision.")}>
            <Switch checked={p.autoNext} onChange={set("autoNext")} label={t("Passer à l'alerte suivante", "Go to the next alert")} />
          </Row>
          <Row t={t("Afficher le parcours dans la cascade", "Show the cascade route")} d={t("Montre par où chaque explication est passée.", "Shows where each explanation went.")}>
            <Switch checked={p.showRoute} onChange={set("showRoute")} label={t("Afficher le parcours", "Show the route")} />
          </Row>
        </div>
      </Card>
    </Page>
  );
}
