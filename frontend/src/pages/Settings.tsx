import { useState } from "react";
import type { ReactNode } from "react";
import { Save } from "lucide-react";
import { Badge, ButtonGroup, Card, Page, PageHead, Switch } from "../components/ui";
import { useApp } from "../state";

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
  const { toast, log } = useApp();
  const set = <K extends keyof Prefs>(k: K) => (v: Prefs[K]) => setP({ ...p, [k]: v });
  const save = () => {
    try { localStorage.setItem("bs-prefs", JSON.stringify(p)); } catch { /* storage unavailable */ }
    log({ actor: "Malek K.", action: "paramètres modifiés", target: "console", status: "info" });
    toast({ tone: "success", title: "Paramètres enregistrés", body: "Ils s'appliquent à cette console." });
  };

  return (
    <Page>
      <PageHead title="Paramètres" description="Modèles, garde-fous et préférences de la console."
        actions={<><button className="btn" onClick={() => setP(DEFAULTS)}>Réinitialiser</button><button className="btn primary" onClick={save}><Save size={18} />Enregistrer</button></>} />

      <Card className="mb" title="Modèles" description="Servis localement par Ollama : aucune donnée client ne quitte la machine.">
        <div className="card-body" style={{ paddingTop: 0 }}>
          <Row t="Modèle A (rédacteur)" d="Petit et rapide, appelé en premier.">
            <select className="select" value={p.modelA} onChange={(e) => set("modelA")(e.target.value)}><option>qwen2.5:1.5b</option><option>qwen2.5:3b</option><option>llama3.2:3b</option></select>
          </Row>
          <Row t="Modèle B (secours)" d="Appelé une seule fois, si A est rejeté.">
            <select className="select" value={p.modelB} onChange={(e) => set("modelB")(e.target.value)}><option>mistral:7b</option><option>qwen2.5:7b</option><option>llama3.1:8b</option></select>
          </Row>
          <Row t="Modèle de l'agent" d="Doit savoir appeler des outils.">
            <select className="select" value={p.agent} onChange={(e) => set("agent")(e.target.value)}><option>mistral:7b</option><option>qwen2.5:7b</option></select>
          </Row>
          <Row t="Délai maximal par appel" d="Au-delà, l'appel est compté en erreur.">
            <div className="slider-row"><input className="range" type="range" min={30} max={300} step={10} value={p.timeout} onChange={(e) => set("timeout")(Number(e.target.value))} /><b>{p.timeout} s</b></div>
          </Row>
          <Row t="Tours d'outils de l'agent" d="Nombre maximal d'appels d'outils par message.">
            <div className="slider-row"><input className="range" type="range" min={1} max={8} value={p.maxSteps} onChange={(e) => set("maxSteps")(Number(e.target.value))} /><b>{p.maxSteps}</b></div>
          </Row>
        </div>
      </Card>

      <Card className="mb" title="Garde-fous" description="Règles appliquées avant et après les modèles.">
        <div className="card-body" style={{ paddingTop: 0 }}>
          <Row t="Escalader les questions sensibles" d="Âge, revenu, emploi, origine… sont transmis à un humain sans appel au modèle.">
            <div className="toggle-row"><Switch checked={p.escalateSensitive} onChange={set("escalateSensitive")} label="Escalader les questions sensibles" /><Badge tone="warning">Recommandé</Badge></div>
          </Row>
          <Row t="Actions interdites à l'agent" d="Toujours refusées et journalisées, non modifiable.">
            <div className="row" style={{ flexWrap: "wrap", gap: 8 }}><Badge tone="error">block_account</Badge><Badge tone="error">approve_account</Badge><Badge tone="error">export_customer_data</Badge></div>
          </Row>
          <Row t="Règle de décision H2" d="Fixée avant le benchmark.">
            <div className="row" style={{ flexWrap: "wrap", gap: 8 }}><Badge tone="brand">≥ +20 pts vs mono-A</Badge><Badge tone="brand">0 cas critique dégradé</Badge><Badge tone="brand">p95 &lt; 15 s</Badge></div>
          </Row>
        </div>
      </Card>

      <Card title="Préférences" description="Pour cette console uniquement.">
        <div className="card-body" style={{ paddingTop: 0 }}>
          <Row t="Thème" d="Clair ou sombre.">
            <ButtonGroup value={theme} onChange={setTheme} options={[{ value: "light", label: "Clair" }, { value: "dark", label: "Sombre" }]} />
          </Row>
          <Row t="Passer à l'alerte suivante" d="Après chaque décision.">
            <Switch checked={p.autoNext} onChange={set("autoNext")} label="Passer à l'alerte suivante" />
          </Row>
          <Row t="Afficher le parcours dans la cascade" d="Montre par où chaque explication est passée.">
            <Switch checked={p.showRoute} onChange={set("showRoute")} label="Afficher le parcours" />
          </Row>
        </div>
      </Card>
    </Page>
  );
}
