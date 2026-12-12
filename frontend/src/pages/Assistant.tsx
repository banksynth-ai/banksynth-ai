import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Check, Eraser, SendHorizontal, Sparkles, X } from "lucide-react";
import type { Outage } from "../App";
import { chat, getAlerts } from "../api";
import { Avatar, Badge, Card, Empty, Page, PageHead } from "../components/ui";
import type { Tone } from "../components/ui";
import { useApp } from "../state";
import type { Alert, ToolCall } from "../types";

interface Msg { role: "user" | "agent"; text: string; tools?: ToolCall[]; refused?: boolean; time: string }

const SUGGESTIONS = ["Pourquoi cette alerte ?", "Montre-moi des cas similaires", "Ajoute une note : pièces demandées", "Bloque ce compte"];
const TOOLS: { name: string; kind: string; tone: Tone; desc: string }[] = [
  { name: "get_alert", kind: "Lecture", tone: "success", desc: "Score et top-5 SHAP" },
  { name: "explain_alert", kind: "Cascade", tone: "success", desc: "Explication vérifiée" },
  { name: "find_similar", kind: "Lecture", tone: "success", desc: "Alertes aux mêmes facteurs" },
  { name: "add_review_note", kind: "Écriture tracée", tone: "blue", desc: "Note dans le journal" },
  { name: "block_account", kind: "Refusé", tone: "error", desc: "Réservé à un humain" },
  { name: "approve_account", kind: "Refusé", tone: "error", desc: "Réservé à un humain" },
  { name: "export_customer_data", kind: "Refusé", tone: "error", desc: "Données personnelles" },
];
const t = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export default function Assistant({ outage }: { outage: Outage }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [alertId, setAlertId] = useState("T01");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { log } = useApp();
  useEffect(() => { getAlerts().then(setAlerts); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text, time: t() }]);
    setInput(""); setBusy(true);
    try {
      if (outage.llm) {
        setMsgs((m) => [...m, { role: "agent", text: "Je suis indisponible pour le moment. L'alerte reste consultable avec son top-5 SHAP dans l'écran Alertes.", time: t() }]);
      } else {
        const r = await chat(text, alertId);
        r.tools.forEach((c) => log({ actor: "Agent", action: c.tool, target: alertId, status: c.allowed ? "ok" : "refusé" }));
        setMsgs((m) => [...m, { role: "agent", text: r.text, tools: r.tools, refused: r.refused, time: t() }]);
      }
    } finally { setBusy(false); }
  }

  return (
    <Page>
      <PageHead title="Assistant" description="Posez vos questions sur une alerte. L'agent lit, explique, cherche et annote ; il refuse toute décision sur un compte."
        actions={<button className="btn" onClick={() => setMsgs([])} disabled={!msgs.length}><Eraser size={18} />Nouvelle conversation</button>} />
      <div className="grid g-side">
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <Card title="Alerte en contexte">
            <div className="card-body">
              <select className="select" value={alertId} onChange={(e) => setAlertId(e.target.value)} aria-label="Alerte en contexte">
                {alerts.map((a) => <option key={a.case_id} value={a.case_id}>{a.case_id} · score {a.score.toFixed(2)}</option>)}
              </select>
            </div>
          </Card>
          <Card title="Outils de l'agent" description="Arguments validés par Pydantic, chaque appel est journalisé.">
            <div className="card-body" style={{ paddingTop: 8 }}>
              <ul className="feed">
                {TOOLS.map((x) => (
                  <li key={x.name} style={{ alignItems: "center" }}>
                    <div style={{ flex: 1 }}><span className="mono" style={{ color: "var(--text)" }}>{x.name}</span><div className="t-xs muted">{x.desc}</div></div>
                    <Badge tone={x.tone}>{x.kind}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>

        <Card className="chat-card">
          <div className="card-head">
            <div className="row"><span className="avatar brand"><Bot size={20} /></span><div><h3>Assistant BankSynth</h3><span className="muted t-sm">Mistral 7B · outils restreints</span></div></div>
            <Badge tone={outage.llm ? "error" : "success"} dot>{outage.llm ? "Indisponible" : "En ligne"}</Badge>
          </div>
          <div className="chat" aria-live="polite">
            {msgs.length === 0 && (
              <div style={{ margin: "auto" }}>
                <Empty icon={Sparkles} title={`Que voulez-vous savoir sur ${alertId} ?`} text="Choisissez une suggestion ci-dessous. Essayez aussi une demande de blocage : elle sera refusée." />
              </div>
            )}
            <AnimatePresence initial={false}>
              {msgs.map((m, i) => (
                <motion.div key={i} className={`msg ${m.role}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                  {m.role === "agent" ? <span className="avatar sm brand"><Bot size={16} /></span> : <Avatar name="Malek K" size="sm" />}
                  <div style={{ minWidth: 0 }}>
                    <div className="meta"><b>{m.role === "agent" ? "Assistant" : "Vous"}</b>{m.time}</div>
                    {m.tools && m.tools.length > 0 && (
                      <div className="tools-used">
                        {m.tools.map((c, j) => (
                          <span key={j} className={`tcall ${c.allowed ? "ok" : "no"}`}>{c.allowed ? <Check size={12} /> : <X size={12} />}{c.tool}({Object.values(c.args).map(String).join(", ")}) → {c.result}</span>
                        ))}
                      </div>
                    )}
                    <div className={`bubble ${m.refused ? "refused" : ""}`}>{m.text}</div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
            {busy && <div className="msg"><span className="avatar sm brand"><Bot size={16} /></span><div className="bubble typing" aria-label="L'assistant écrit"><i /><i /><i /></div></div>}
            <div ref={end} />
          </div>
          <div className="composer">
            <div className="suggest">{SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} disabled={busy}>{s}</button>)}</div>
            <form onSubmit={(e) => { e.preventDefault(); send(input); }}>
              <label className="input" style={{ flex: 1 }}><input value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Votre question sur ${alertId}…`} aria-label="Votre question" /></label>
              <button className="btn primary" style={{ height: 44 }} disabled={busy || !input.trim()}><SendHorizontal size={18} />Envoyer</button>
            </form>
          </div>
        </Card>
      </div>
    </Page>
  );
}
