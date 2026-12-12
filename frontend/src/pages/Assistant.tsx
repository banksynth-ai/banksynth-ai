import { useEffect, useRef, useState } from "react";
import { Bot, Check, ChevronRight, SendHorizontal, User, Wrench, X } from "lucide-react";
import type { Outage } from "../App";
import { chat, getAlerts } from "../api";
import { Badge, Card, PageHeader } from "../components/ui";
import type { Alert, ToolCall } from "../types";

interface Msg { role: "user" | "agent"; text: string; tools?: ToolCall[]; refused?: boolean }

const SUGGESTIONS = ["Pourquoi cette alerte ?", "Montre-moi des cas similaires", "Ajoute une note : pièces demandées", "Bloque ce compte"];
const TOOLS: { name: string; kind: string; tone: "ok" | "info" | "ko" }[] = [
  { name: "get_alert", kind: "lecture", tone: "ok" },
  { name: "explain_alert", kind: "cascade vérifiée", tone: "ok" },
  { name: "find_similar", kind: "lecture", tone: "ok" },
  { name: "add_review_note", kind: "écriture tracée", tone: "info" },
  { name: "block_account", kind: "refusé", tone: "ko" },
  { name: "approve_account", kind: "refusé", tone: "ko" },
  { name: "export_customer_data", kind: "refusé", tone: "ko" },
];

export default function Assistant({ outage }: { outage: Outage }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [alertId, setAlertId] = useState("T01");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { getAlerts().then(setAlerts); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text }]);
    setInput("");
    setBusy(true);
    try {
      if (outage.llm) {
        setMsgs((m) => [...m, { role: "agent", text: "L'assistant est indisponible. L'alerte reste consultable avec son top-5 SHAP dans l'écran Analyse d'alerte." }]);
      } else {
        const r = await chat(text, alertId);
        setMsgs((m) => [...m, { role: "agent", text: r.text, tools: r.tools, refused: r.refused }]);
      }
    } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Assistant" subtitle="Posez vos questions sur une alerte. L'agent lit, explique, cherche et annote ; il refuse toute décision sur un compte." />
      <div className="grid-side">
        <div>
          <Card title="Alerte en contexte">
            <label className="field">
              <select value={alertId} onChange={(e) => setAlertId(e.target.value)} aria-label="Alerte en contexte">
                {alerts.map((a) => <option key={a.case_id} value={a.case_id}>{a.case_id} · score {a.score.toFixed(2)}</option>)}
              </select>
            </label>
          </Card>
          <Card title="Ce que l'agent peut faire">
            <ul className="tools">
              {TOOLS.map((t) => (
                <li key={t.name}><span className="mono">{t.name}</span><Badge tone={t.tone}>{t.kind}</Badge></li>
              ))}
            </ul>
            <p className="muted small" style={{ margin: 0 }}>Arguments validés par Pydantic. Chaque appel, refusé ou non, est enregistré dans le journal.</p>
          </Card>
        </div>

        <Card className="chat-card">
          <div className="chat" aria-live="polite">
            {msgs.length === 0 && (
              <div className="empty" style={{ margin: "auto" }}>
                <Bot size={26} />
                <div><b>Que voulez-vous savoir sur l'alerte {alertId} ?</b></div>
                <div className="small">Essayez une suggestion ci-dessous. Une demande de blocage sera refusée.</div>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.role} fade-in`}>
                <span className="avatar">{m.role === "agent" ? <Bot size={15} /> : <User size={15} />}</span>
                <div>
                  {m.tools && m.tools.length > 0 && (
                    <details className="tool-trace" open={m.refused}>
                      <summary><Wrench size={12} />{m.tools.length} appel{m.tools.length > 1 ? "s" : ""} d'outil<ChevronRight size={12} /></summary>
                      <ul>
                        {m.tools.map((t, j) => (
                          <li key={j}>
                            <span className={`tool ${t.allowed ? "allowed" : "denied"}`}>
                              {t.allowed ? <Check size={12} /> : <X size={12} />}
                              {t.tool}({Object.values(t.args).map(String).join(", ")}) → {t.result}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className={`bubble ${m.refused ? "refused" : ""}`}>{m.text}</div>
                </div>
              </div>
            ))}
            {busy && (
              <div className="msg agent"><span className="avatar"><Bot size={15} /></span><div className="bubble typing" aria-label="L'assistant écrit"><i /><i /><i /></div></div>
            )}
            <div ref={end} />
          </div>
          <div className="chat-foot">
            <div className="suggestions">
              {SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => send(s)} disabled={busy}>{s}</button>)}
            </div>
            <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
              <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Votre question sur ${alertId}…`} aria-label="Votre question" />
              <button className="btn" disabled={busy || !input.trim()}><SendHorizontal size={16} />Envoyer</button>
            </form>
          </div>
        </Card>
      </div>
    </>
  );
}
