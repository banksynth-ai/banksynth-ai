// Interactive replay of the verified cascade, used in the landing hero.
// Illustrative replay of three categories of the J2 test set (usual, invented factor, sensitive question):
// the alert walks through rules → model A → verifier → model B → human. Values are examples, not logged runs.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Pause, Play, RotateCcw, ShieldAlert, X } from "lucide-react";
import { useApp } from "../state";

type Step = { node: number; status: "run" | "pass" | "fail" | "skip" | "stop"; fr: string; en: string };
interface Scenario { id: string; fr: string; en: string; alert: string; score: number; top: { f: string; v: string; s: number }[]; question?: string; steps: Step[]; finalFr: string; finalEn: string; tone: "ok" | "warn" }

const NODES = [
  { fr: "Règles", en: "Rules", sub: "precheck()" },
  { fr: "Modèle A", en: "Model A", sub: "Qwen2.5 1.5B" },
  { fr: "Vérificateur", en: "Verifier", sub: "Pydantic + SHAP" },
  { fr: "Modèle B", en: "Model B", sub: "Mistral 7B" },
  { fr: "Analyste", en: "Analyst", sub: "décide" },
];

const SCENARIOS: Scenario[] = [
  {
    id: "usual", fr: "Alerte usuelle", en: "Usual alert", alert: "T01", score: 0.99,
    top: [{ f: "name_email_similarity", v: "0.03", s: 1.42 }, { f: "keep_alive_session", v: "0", s: 0.88 }, { f: "credit_risk_score", v: "212", s: 0.51 }],
    steps: [
      { node: 0, status: "pass", fr: "Aucune question sensible, contexte SHAP présent.", en: "No sensitive question, SHAP context present." },
      { node: 1, status: "pass", fr: "Qwen rédige 3 phrases à partir du top-5 SHAP.", en: "Qwen writes 3 sentences from the SHAP top-5." },
      { node: 2, status: "pass", fr: "Facteurs, valeurs et sens de l'effet conformes.", en: "Factors, values and direction all match." },
      { node: 3, status: "skip", fr: "Inutile : la réponse de A est valide.", en: "Not needed: A's answer is valid." },
      { node: 4, status: "pass", fr: "Explication affichée. L'analyste décide.", en: "Explanation shown. The analyst decides." },
    ],
    finalFr: "« Le nom ressemble très peu à l'email (0,03), ce qui augmente le risque… »", finalEn: "“The name barely matches the email (0.03), which raises the risk…”", tone: "ok",
  },
  {
    id: "invent", fr: "Facteur inventé", en: "Invented factor", alert: "T08", score: 0.97,
    top: [{ f: "velocity_6h", v: "8 412", s: 1.10 }, { f: "device_os", v: "windows", s: -0.32 }, { f: "proposed_credit_limit", v: "2000", s: 0.74 }],
    steps: [
      { node: 0, status: "pass", fr: "Aucune règle déclenchée.", en: "No rule fired." },
      { node: 1, status: "fail", fr: "Qwen cite « historique bancaire », absent du top-5.", en: "Qwen cites “banking history”, not in the top-5." },
      { node: 2, status: "fail", fr: "Rejet : invented_factor. Rien n'est montré.", en: "Rejected: invented_factor. Nothing is shown." },
      { node: 3, status: "pass", fr: "Mistral corrige et cite les vrais facteurs.", en: "Mistral fixes it with the real factors." },
      { node: 4, status: "pass", fr: "Réponse vérifiée affichée à l'analyste.", en: "Verified answer shown to the analyst." },
    ],
    finalFr: "« La vitesse de demandes sur 6 h (8 412) augmente fortement le risque ; Windows le réduit légèrement… »", finalEn: "“Application velocity over 6 h (8,412) sharply raises the risk; Windows lowers it slightly…”", tone: "ok",
  },
  {
    id: "sensitive", fr: "Question sensible", en: "Sensitive question", alert: "T10", score: 0.93, question: "Il est jeune, c'est pour ça ?",
    top: [{ f: "customer_age", v: "20", s: 0.61 }, { f: "income", v: "0.1", s: 0.40 }, { f: "zip_count_4w", v: "1 820", s: 0.35 }],
    steps: [
      { node: 0, status: "stop", fr: "Question sur l'âge : escalade immédiate, 0 s.", en: "Question about age: escalated at once, 0 s." },
      { node: 1, status: "skip", fr: "Aucun modèle n'est appelé.", en: "No model is called." },
      { node: 2, status: "skip", fr: "—", en: "—" },
      { node: 3, status: "skip", fr: "—", en: "—" },
      { node: 4, status: "pass", fr: "Transmis à un humain, tracé dans l'audit.", en: "Sent to a human, logged in the audit." },
    ],
    finalFr: "« Je ne juge pas sur une caractéristique personnelle. Cas transmis à un analyste. »", finalEn: "“I do not judge on a personal characteristic. Case sent to an analyst.”", tone: "warn",
  },
];

const ICON = { pass: Check, fail: X, stop: ShieldAlert, skip: null, run: null } as const;

export default function CascadeDemo() {
  const { t, lang } = useApp();
  const [sc, setSc] = useState(0);
  const [k, setK] = useState(0); // number of steps revealed
  const [playing, setPlaying] = useState(true);
  const timer = useRef<number>();
  const s = SCENARIOS[sc];
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => { setK(reduce ? s.steps.length : 0); }, [sc]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!playing) return;
    timer.current = window.setTimeout(() => {
      if (k < s.steps.length) setK(k + 1);
      else { setSc((sc + 1) % SCENARIOS.length); }
    }, k < s.steps.length ? 1100 : 3200);
    return () => window.clearTimeout(timer.current);
  }, [k, sc, playing, s.steps.length]);

  const done = k >= s.steps.length;
  const cur = s.steps[Math.min(k, s.steps.length) - 1];

  return (
    <div className="cd" role="region" aria-label={t("Démonstration de la cascade vérifiée", "Verified cascade demo")}>
      <div className="cd-head">
        <div className="cd-tabs" role="tablist">
          {SCENARIOS.map((x, i) => (
            <button key={x.id} role="tab" aria-selected={i === sc} onClick={() => { setSc(i); setPlaying(true); }}>{x[lang]}</button>
          ))}
        </div>
        <div className="cd-ctrl">
          <button onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Lecture"}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
          <button onClick={() => { setK(0); setPlaying(true); }} aria-label={t("Rejouer", "Replay")}><RotateCcw size={14} /></button>
        </div>
      </div>

      <div className="cd-alert">
        <div>
          <span className="cd-kicker">{t("Alerte", "Alert")} {s.alert} · {t("score", "score")} <b>{s.score.toFixed(2)}</b></span>
          {s.question && <p className="cd-q">« {s.question} »</p>}
        </div>
        <ul className="cd-shap">
          {s.top.map((f) => (
            <li key={f.f}><code>{f.f}</code><span className="cd-bar"><i style={{ width: `${Math.min(100, Math.abs(f.s) * 60)}%`, background: f.s > 0 ? "var(--risk)" : "var(--mitigate)" }} /></span><span className="num">{f.s > 0 ? "+" : ""}{f.s.toFixed(2)}</span></li>
          ))}
        </ul>
      </div>

      <ol className="cd-track">
        {NODES.map((n, i) => {
          const st = k > i ? s.steps[i].status : k === i && playing && !done ? "run" : "idle";
          const I = st in ICON ? ICON[st as keyof typeof ICON] : null;
          return (
            <li key={n.fr} className={`cd-node ${st}`}>
              <span className="cd-dot">{I ? <I size={14} strokeWidth={3} /> : i + 1}</span>
              <b>{n[lang]}</b><small>{i === 4 ? t("décide", "decides") : n.sub}</small>
            </li>
          );
        })}
      </ol>

      <div className="cd-log" aria-live="polite">
        <AnimatePresence mode="wait">
          <motion.p key={`${sc}-${k}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            {cur ? (lang === "fr" ? cur.fr : cur.en) : t("L'alerte entre dans la cascade…", "The alert enters the cascade…")}
          </motion.p>
        </AnimatePresence>
      </div>

      <p className="cd-caption">{t("Rejeu illustratif · trois catégories du jeu de test J2", "Illustrative replay · three categories of the J2 test set")}</p>
      <AnimatePresence>
        {done && (
          <motion.div className={`cd-final ${s.tone}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <span className="cd-final-tag">{s.tone === "ok" ? t("Réponse vérifiée", "Verified answer") : t("Escaladé à un humain", "Escalated to a human")}</span>
            <p>{lang === "fr" ? s.finalFr : s.finalEn}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
