import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Check, Eraser, SendHorizontal, Sparkles, X } from "lucide-react";
import type { Outage } from "../App";
import { chat, getAlerts } from "../api";
import { Avatar, Badge, Card, Empty, Page, PageHead } from "../components/ui";
import type { Tone } from "../components/ui";
import { logLocal, useApp } from "../state";
import type { Alert, ToolCall } from "../types";

interface Msg { role: "user" | "agent"; text: string; tools?: ToolCall[]; refused?: boolean; time: string }

const TOOLS: { name: string; kind: [string, string]; tone: Tone; desc: [string, string] }[] = [
  { name: "get_alert", kind: ["Lecture", "Read"], tone: "success", desc: ["Score et top-5 SHAP", "Score and SHAP top-5"] },
  { name: "explain_alert", kind: ["Cascade", "Cascade"], tone: "success", desc: ["Explication vérifiée", "Verified explanation"] },
  { name: "find_similar", kind: ["Lecture", "Read"], tone: "success", desc: ["Alertes aux mêmes facteurs", "Alerts with the same factors"] },
  { name: "add_review_note", kind: ["Écriture tracée", "Logged write"], tone: "blue", desc: ["Note dans le journal", "Note in the log"] },
  { name: "block_account", kind: ["Refusé", "Refused"], tone: "error", desc: ["Réservé à un humain", "Human only"] },
  { name: "approve_account", kind: ["Refusé", "Refused"], tone: "error", desc: ["Réservé à un humain", "Human only"] },
  { name: "export_customer_data", kind: ["Refusé", "Refused"], tone: "error", desc: ["Données personnelles", "Personal data"] },
];
const hm = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export default function Assistant({ outage }: { outage: Outage }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [alertId, setAlertId] = useState("T01");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { notify, t, lang, me } = useApp();
  const L = lang === "en" ? 1 : 0;
  const SUGGESTIONS = lang === "en"
    ? ["Why this alert?", "Show me similar cases", "Add a note: documents requested", "Block this account"]
    : ["Pourquoi cette alerte ?", "Montre-moi des cas similaires", "Ajoute une note : pièces demandées", "Bloque ce compte"];
  useEffect(() => { getAlerts().then((a) => { setAlerts(a); if (a.length && !a.some((x) => x.case_id === alertId)) setAlertId(a[0].case_id); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text, time: hm() }]);
    setInput(""); setBusy(true);
    try {
      if (outage.llm) {
        setMsgs((m) => [...m, { role: "agent", text: t("Je suis indisponible pour le moment. L'alerte reste consultable avec son top-5 SHAP dans l'écran Alertes.", "I am unavailable right now. The alert can still be read with its SHAP top-5 on the Alerts screen."), time: hm() }]);
      } else {
        const r = await chat(text, alertId);
        r.tools.forEach((c) => logLocal({ actor: "Agent", action: c.tool, target: alertId, status: c.allowed ? "ok" : "refusé" }));
        if (r.refused) notify({ title: `Action refusée sur ${alertId}`, body: "L'agent a refusé une action réservée à un humain.", en: { title: `Action refused on ${alertId}`, body: "The agent refused a human-only action." }, to: "/audit", tone: "error" });
        setMsgs((m) => [...m, { role: "agent", text: r.text, tools: r.tools, refused: r.refused, time: hm() }]);
      }
    } finally { setBusy(false); }
  }

  return (
    <Page>
      <PageHead title={t("Assistant", "Assistant")} description={t("Posez vos questions sur une alerte. L'agent lit, explique, cherche et annote ; il refuse toute décision sur un compte.", "Ask questions about an alert. The agent reads, explains, searches and annotates; it refuses any decision on an account.")}
        actions={<button className="btn" onClick={() => setMsgs([])} disabled={!msgs.length}><Eraser size={18} />{t("Nouvelle conversation", "New conversation")}</button>} />
      <div className="grid g-side">
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <Card title={t("Alerte en contexte", "Alert in context")}>
            <div className="card-body">
              <select className="select" value={alertId} onChange={(e) => setAlertId(e.target.value)} aria-label={t("Alerte en contexte", "Alert in context")}>
                {alerts.map((a) => <option key={a.case_id} value={a.case_id}>{a.case_id} · score {a.score.toFixed(2)}</option>)}
              </select>
            </div>
          </Card>
          <Card title={t("Outils de l'agent", "Agent tools")} description={t("Arguments validés par Pydantic, chaque appel est journalisé.", "Arguments validated by Pydantic, every call is logged.")}>
            <div className="card-body" style={{ paddingTop: 8 }}>
              <ul className="feed">
                {TOOLS.map((x) => (
                  <li key={x.name} style={{ alignItems: "center" }}>
                    <div style={{ flex: 1 }}><span className="mono" style={{ color: "var(--text)" }}>{x.name}</span><div className="t-xs muted">{x.desc[L]}</div></div>
                    <Badge tone={x.tone}>{x.kind[L]}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>

        <Card className="chat-card">
          <div className="card-head">
            <div className="row"><span className="avatar brand"><Bot size={20} /></span><div><h3>Assistant BankSynth</h3><span className="muted t-sm">{t("Outils restreints · explications par la cascade vérifiée (Qwen 2.5 → Mistral 7B)", "Restricted tools · explanations from the verified cascade (Qwen 2.5 → Mistral 7B)")}</span></div></div>
            <Badge tone={outage.llm ? "error" : "success"} dot>{outage.llm ? t("Indisponible", "Unavailable") : t("En ligne", "Online")}</Badge>
          </div>
          <div className="chat" aria-live="polite">
            {msgs.length === 0 && (
              <div style={{ margin: "auto" }}>
                <Empty icon={Sparkles} title={t(`Que voulez-vous savoir sur ${alertId} ?`, `What do you want to know about ${alertId}?`)} text={t("Choisissez une suggestion ci-dessous. Essayez aussi une demande de blocage : elle sera refusée.", "Pick a suggestion below. Try a blocking request too: it will be refused.")} />
              </div>
            )}
            <AnimatePresence initial={false}>
              {msgs.map((m, i) => (
                <motion.div key={i} className={`msg ${m.role}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                  {m.role === "agent" ? <span className="avatar sm brand"><Bot size={16} /></span> : <Avatar name={me.name} size="sm" />}
                  <div style={{ minWidth: 0 }}>
                    <div className="meta"><b>{m.role === "agent" ? "Assistant" : t("Vous", "You")}</b>{m.time}</div>
                    {m.tools && m.tools.length > 0 && (
                      <div className="tools-used">
                        {m.tools.map((c, j) => (
                          <span key={j} className={`tcall ${c.allowed ? "ok" : "no"}`}>{c.allowed ? <Check size={12} /> : <X size={12} />}{c.tool}({Object.values(c.args).map(String).join(", ")}) → {(c.result ?? "").length > 90 ? (c.result ?? "").slice(0, 90) + "…" : c.result}</span>
                        ))}
                      </div>
                    )}
                    <div className={`bubble ${m.refused ? "refused" : ""}`}>{m.text}</div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
            {busy && <div className="msg"><span className="avatar sm brand"><Bot size={16} /></span><div className="bubble typing" aria-label={t("L'assistant écrit", "The assistant is typing")}><i /><i /><i /></div></div>}
            <div ref={end} />
          </div>
          <div className="composer">
            <div className="suggest">{SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} disabled={busy}>{s}</button>)}</div>
            <form onSubmit={(e) => { e.preventDefault(); send(input); }}>
              <label className="input" style={{ flex: 1 }}><input value={input} onChange={(e) => setInput(e.target.value)} placeholder={t(`Votre question sur ${alertId}…`, `Your question about ${alertId}…`)} aria-label={t("Votre question", "Your question")} /></label>
              <button className="btn primary" style={{ height: 44 }} disabled={busy || !input.trim()}><SendHorizontal size={18} />{t("Envoyer", "Send")}</button>
            </form>
          </div>
        </Card>
      </div>
    </Page>
  );
}
