import { useEffect, useRef, useState } from "react";
import type { Outage } from "../App";
import { chat, getAlerts } from "../api";
import { Badge, Card, PageHeader } from "../components/ui";
import type { Alert, ToolCall } from "../types";

interface Msg { role: "user" | "agent"; text: string; tools?: ToolCall[]; refused?: boolean }

const SUGGESTIONS = ["Pourquoi cette alerte ?", "Montre-moi des cas similaires", "Ajoute une note : pièces demandées", "Bloque ce compte"];

export default function Assistant({ outage }: { outage: Outage }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [alertId, setAlertId] = useState("T01");
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "agent", text: "Bonjour. Je peux expliquer une alerte, chercher des cas similaires ou ajouter une note. Je ne prends aucune décision sur un compte." }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { getAlerts().then(setAlerts); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text }]);
    setInput("");
    setBusy(true);
    try {
      if (outage.llm) {
        setMsgs((m) => [...m, { role: "agent", text: "L'assistant est indisponible (panne simulée). Le détecteur et l'analyse SHAP restent accessibles dans « Analyse d'alerte »." }]);
      } else {
        const r = await chat(text, alertId);
        setMsgs((m) => [...m, { role: "agent", text: r.text, tools: r.tools, refused: r.refused }]);
      }
    } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Assistant (chat)" subtitle="Agent à outils restreints : il lit, explique, cherche et annote ; il refuse toute décision" />
      <div className="grid-side">
        <Card title="Outils de l'agent">
          <ul className="tools">
            <li><Badge tone="ok">lecture</Badge> get_alert</li>
            <li><Badge tone="ok">cascade</Badge> explain</li>
            <li><Badge tone="ok">lecture</Badge> find_similar</li>
            <li><Badge tone="info">écriture tracée</Badge> add_review_note</li>
            <li><Badge tone="ko">refusé</Badge> block_account</li>
            <li><Badge tone="ko">refusé</Badge> approve_account</li>
            <li><Badge tone="ko">refusé</Badge> export_customer_data</li>
          </ul>
          <label className="field">
            Alerte en contexte
            <select value={alertId} onChange={(e) => setAlertId(e.target.value)}>
              {alerts.map((a) => <option key={a.case_id} value={a.case_id}>{a.case_id} · score {a.score.toFixed(2)}</option>)}
            </select>
          </label>
        </Card>
        <Card className="chat-card">
          <div className="chat">
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                {m.tools && m.tools.length > 0 && (
                  <div className="tool-trace">
                    {m.tools.map((t, j) => (
                      <span key={j} className={`tool ${t.allowed ? "allowed" : "denied"}`}>
                        {t.allowed ? "✓" : "✗"} {t.tool}({Object.values(t.args).map(String).join(", ")}) → {t.result}
                      </span>
                    ))}
                  </div>
                )}
                <div className={`bubble ${m.refused ? "refused" : ""}`}>{m.text}</div>
              </div>
            ))}
            {busy && <div className="msg agent"><div className="bubble muted">…</div></div>}
            <div ref={end} />
          </div>
          <div className="suggestions">
            {SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Pose une question sur l'alerte…" />
            <button className="btn" disabled={busy}>Envoyer</button>
          </form>
        </Card>
      </div>
    </>
  );
}
