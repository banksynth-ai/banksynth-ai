// Public home page: what BankSynth AI is, how it works, what was measured, who uses it.
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, XAxis, YAxis } from "recharts";
import {
  ArrowRight, Bot, Check, Database, Eye, FileSearch, FlaskConical, Github, Languages, Layers, Lock, Moon, Radar,
  ScrollText, ShieldCheck, Sparkles, Sun, UserCheck, Users, Workflow, X,
} from "lucide-react";
import CascadeDemo from "../components/CascadeDemo";
import { ROLES } from "../auth";
import type { Role } from "../auth";
import { useApp } from "../state";
import "../landing.css";
import shotDash from "../assets/shots/dashboard.webp";
import shotDashDark from "../assets/shots/dashboard-sombre.webp";
import shotAlert from "../assets/shots/alertes.webp";
import shotEsc from "../assets/shots/escalades.webp";
import shotRcl from "../assets/shots/reclamations.webp";
import shotAdmin from "../assets/shots/admin.webp";
import shotMobile from "../assets/shots/mobile.webp";

const REPO = "https://github.com/banksynth-ai/banksynth-ai";

function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 0.55, delay, ease: [0.2, 0.7, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}

function BrowserFrame({ src, alt, url = "console.banksynth.demo" }: { src: string; alt: string; url?: string }) {
  return (
    <div className="bf">
      <div className="bf-bar"><span /><span /><span /><div className="bf-url"><Lock size={11} />{url}</div></div>
      <img src={src} alt={alt} loading="lazy" />
    </div>
  );
}

function Showcase() {
  const { t, lang } = useApp();
  const tabs: { k: Role; img: string; title: string; text: string; points: string[] }[] = [
    { k: "analyst", img: shotAlert, title: t("L'analyste traite et décide", "The analyst works and decides"), text: t("File d'alertes triée par score, explication vérifiée, parcours dans la cascade, notes du dossier et décision en un clic.", "Alert queue sorted by score, verified explanation, route through the cascade, case notes and a one-click decision."), points: [t("Explication en quelques secondes", "Explanation in seconds"), t("Notes et escalade", "Notes and escalation"), t("Raccourcis clavier", "Keyboard shortcuts")] },
    { k: "supervisor", img: shotEsc, title: t("Le superviseur valide", "The supervisor signs off"), text: t("Les escalades arrivent dans une file dédiée. Lui seul confirme un blocage ou le lève, avec un motif obligatoire.", "Escalations land in a dedicated queue. Only they confirm or release a block, with a mandatory reason."), points: [t("Blocage avec motif", "Block with a reason"), t("Réclamations clients", "Customer complaints"), t("Statistiques de l'équipe", "Team statistics")] },
    { k: "auditor", img: shotRcl, title: t("L'auditeur contrôle", "The auditor reviews"), text: t("Tout est visible, rien n'est modifiable : réclamations, journal complet, trace de chaque réponse de l'IA.", "Everything is visible, nothing is editable: complaints, full log, trace of every AI answer."), points: [t("Lecture seule", "Read-only"), t("Export du journal", "Log export"), t("Refus de l'IA tracés", "AI refusals logged")] },
    { k: "admin", img: shotAdmin, title: t("L'administrateur gère les accès", "The administrator manages access"), text: t("Comptes, rôles, mots de passe temporaires, déblocages, historique des connexions et matrice des droits.", "Accounts, roles, temporary passwords, unlocks, sign-in history and permission matrix."), points: [t("CRUD des utilisateurs", "User CRUD"), t("Demandes de mot de passe", "Password requests"), t("Annonces à l'équipe", "Team announcements")] },
  ];
  const [i, setI] = useState(0);
  const cur = tabs[i];
  return (
    <section className="lp-sec alt" id="produit-visuel">
      <div className="lp-wrap">
        <Reveal className="lp-sec-head center">
          <span className="lp-kicker">{t("La console en images", "The console in pictures")}</span>
          <h2>{t("Un écran par métier.", "One screen per job.")}</h2>
          <p className="lp-p">{t("Les captures ci-dessous viennent de l'application elle-même, en données de démonstration.", "The screenshots below come from the app itself, with demo data.")}</p>
        </Reveal>
        <div className="sc-tabs" role="tablist">
          {tabs.map((x, j) => <button key={x.k} role="tab" aria-selected={i === j} onClick={() => setI(j)} className={ROLES[x.k].tone}><i />{ROLES[x.k][lang]}</button>)}
        </div>
        <div className="sc-body">
          <motion.div key={cur.k} className="sc-text" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
            <h3>{cur.title}</h3>
            <p className="lp-p">{cur.text}</p>
            <ul className="lp-checks">{cur.points.map((pt) => <li key={pt}><Check size={16} />{pt}</li>)}</ul>
            <Link to="/connexion" className="lp-btn primary sm" style={{ marginTop: 24 }}>{t(`Essayer en tant que ${ROLES[cur.k].fr.toLowerCase()}`, `Try as ${ROLES[cur.k].en.toLowerCase()}`)}<ArrowRight size={16} /></Link>
          </motion.div>
          <motion.div key={cur.img} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.45 }}>
            <BrowserFrame src={cur.img} alt={cur.title} />
          </motion.div>
        </div>
      </div>
    </section>
  );
}

function useTheme(): ["light" | "dark", () => void] {
  const [theme, setTheme] = useState<"light" | "dark">(() => (document.documentElement.dataset.theme as "light" | "dark") || "light");
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("bs-theme", theme); } catch { /* ignore */ } }, [theme]);
  return [theme, () => setTheme(theme === "dark" ? "light" : "dark")];
}

export default function Landing() {
  const { t, lang, setLang } = useApp();
  const [theme, toggleTheme] = useTheme();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const bench = [
    { k: t("Prompt seul", "Prompt only"), v: 4.4 },
    { k: t("Petit modèle seul", "Small model alone"), v: 43.3 },
    { k: t("Grand modèle seul", "Large model alone"), v: 57.8 },
    { k: t("Cascade sans règles", "Cascade without rules"), v: 80.0 },
    { k: t("Cascade vérifiée", "Verified cascade"), v: 83.3, hi: true },
  ];

  const nav = [["#produit", t("Produit", "Product")], ["#fonctionnement", t("Fonctionnement", "How it works")], ["#resultats", t("Résultats", "Results")], ["#roles", t("Rôles", "Roles")], ["#responsable", t("IA responsable", "Responsible AI")]];

  return (
    <div className="lp">
      {/* ------------------------------------------------ nav */}
      <header className={`lp-nav ${scrolled ? "scrolled" : ""}`}>
        <div className="lp-wrap lp-nav-in">
          <a href="#top" className="lp-logo"><span className="logo-mark"><ShieldCheck size={18} /></span>BankSynth AI</a>
          <nav className="lp-links" aria-label={t("Sections", "Sections")}>{nav.map(([h, l]) => <a key={h} href={h}>{l}</a>)}</nav>
          <div className="lp-nav-actions">
            <button className="lp-icon" onClick={() => setLang(lang === "fr" ? "en" : "fr")} aria-label={t("Changer de langue", "Change language")}><Languages size={18} /><span>{lang.toUpperCase()}</span></button>
            <button className="lp-icon" onClick={toggleTheme} aria-label={t("Changer de thème", "Switch theme")}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
            <Link to="/connexion" className="lp-btn primary sm">{t("Se connecter", "Sign in")}</Link>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------ hero */}
      <section className="lp-hero" id="top">
        <div className="lp-aurora" aria-hidden="true" />
        <div className="lp-grid-bg" aria-hidden="true" />
        <div className="lp-wrap lp-hero-in">
          <motion.div className="lp-hero-copy" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <span className="lp-pill"><Sparkles size={14} />{t("Console anti-fraude · banque de détail", "Fraud console · retail banking")}</span>
            <h1>{t("Chaque alerte de fraude, expliquée.", "Every fraud alert, explained.")}<br /><span className="lp-h1-soft">{t("Sans jamais inventer.", "Never made up.")}</span></h1>
            <p className="lp-lead">{t(
              "BankSynth AI détecte les ouvertures de compte frauduleuses, puis une cascade de modèles de langage locaux explique chaque alerte à partir de ses vraies causes. Un vérificateur bloque toute réponse fausse. L'humain décide, et tout est tracé.",
              "BankSynth AI flags fraudulent account openings, then a cascade of local language models explains each alert from its real causes. A verifier blocks any wrong answer. A human decides, and everything is logged.")}</p>
            <div className="lp-cta">
              <Link to="/connexion" className="lp-btn primary">{t("Accéder à la console", "Open the console")}<ArrowRight size={18} /></Link>
              <a href="#fonctionnement" className="lp-btn ghost">{t("Voir comment ça marche", "See how it works")}</a>
            </div>
            <ul className="lp-trust">
              <li><Check size={16} />{t("Modèles 100 % locaux", "100% local models")}</li>
              <li><Check size={16} />{t("Aucune décision automatique", "No automated decision")}</li>
              <li><Check size={16} />{t("Données synthétiques", "Synthetic data")}</li>
            </ul>
          </motion.div>
          <motion.div className="lp-hero-visual" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.7, delay: 0.15 }}>
            <BrowserFrame src={theme === "dark" ? shotDashDark : shotDash} alt={t("Tableau de bord de la console", "Console dashboard")} />
            <div className="lp-phone" aria-hidden="true"><img src={shotMobile} alt="" /></div>
            <motion.div className="lp-float f1" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}>
              <span className="lp-float-icon risk"><Radar size={16} /></span>
              <div><b>{t("Alerte T01 · score 0,99", "Alert T01 · score 0.99")}</b><small>{t("Ouverture de compte suspecte", "Suspicious account opening")}</small></div>
            </motion.div>
            <motion.div className="lp-float f2" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1 }}>
              <span className="lp-float-icon ok"><Check size={16} /></span>
              <div><b>{t("Réponse vérifiée", "Verified answer")}</b><small>{t("3 facteurs SHAP · 0 inventé", "3 SHAP factors · 0 invented")}</small></div>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ------------------------------------------------ proof strip */}
      <section className="lp-proof" aria-label={t("Résultats mesurés", "Measured results")}>
        <div className="lp-wrap">
          <div className="lp-proof-grid">
            {[
              { v: "83,3 %", en: "83.3%", fr: "de réponses conformes avec la cascade", enL: "compliant answers with the cascade" },
              { v: "0", en: "0", fr: "réponse fausse montrée à un analyste", enL: "wrong answers shown to an analyst" },
              { v: "21 / 27", en: "21 / 27", fr: "cas critiques réussis, contre 2 pour un modèle seul", enL: "critical cases passed, vs 2 for a single model" },
              { v: "+40 pts", en: "+40 pts", fr: "de conformité face au petit modèle seul", enL: "compliance over the small model alone" },
            ].map((m, i) => (
              <Reveal key={m.fr} delay={i * 0.06} className="lp-proof-item"><b>{lang === "fr" ? m.v : m.en}</b><span>{lang === "fr" ? m.fr : m.enL}</span></Reveal>
            ))}
          </div>
          <p className="lp-foot-note">{t("Mesuré le 12 décembre 2026 sur 30 cas × 3 passages, CPU portable, Ollama, énergie suivie avec CodeCarbon.", "Measured on 12 December 2026, 30 cases × 3 runs, laptop CPU, Ollama, energy tracked with CodeCarbon.")}</p>
        </div>
      </section>

      {/* ------------------------------------------------ problem */}
      <section className="lp-sec" id="produit">
        <div className="lp-wrap lp-split">
          <Reveal>
            <span className="lp-kicker">{t("Le problème", "The problem")}</span>
            <h2>{t("Un score ne dit pas pourquoi.", "A score doesn't say why.")}</h2>
            <p className="lp-p">{t(
              "Réglé à 5 % de faux positifs, le détecteur lève environ 6 000 alertes par mois. Face à un « 0,99 », l'analyste doit retrouver lui-même les raisons, et un chatbot classique invente volontiers des causes plausibles mais fausses.",
              "Tuned at a 5% false-positive rate, the detector raises about 6,000 alerts a month. Faced with a “0.99”, the analyst has to dig up the reasons alone, and a plain chatbot happily makes up plausible but wrong causes.")}</p>
            <p className="lp-p">{t("BankSynth AI donne la raison, prouvée par les contributions SHAP, en quelques secondes.", "BankSynth AI gives the reason, backed by SHAP contributions, in seconds.")}</p>
          </Reveal>
          <Reveal delay={0.1} className="lp-compare">
            <div className="lp-cmp bad">
              <span className="lp-cmp-tag"><X size={14} />{t("Sans BankSynth", "Without BankSynth")}</span>
              <div className="lp-cmp-score">0.99</div>
              <p>{t("Score de risque. Aucune explication.", "Risk score. No explanation.")}</p>
            </div>
            <div className="lp-cmp good">
              <span className="lp-cmp-tag"><Check size={14} />{t("Avec BankSynth", "With BankSynth")}</span>
              <p className="lp-cmp-text">{t("« Le nom ressemble très peu à l'email (0,03) et la session n'est pas maintenue, deux éléments qui augmentent le risque. La décision revient à l'analyste. »", "“The name barely matches the email (0.03) and the session is not kept alive, two things that raise the risk. The decision is the analyst's.”")}</p>
              <div className="lp-cmp-chips"><code>name_email_similarity +1.42</code><code>keep_alive_session +0.88</code></div>
            </div>
          </Reveal>
        </div>
      </section>

      <Showcase />

      {/* ------------------------------------------------ how it works */}
      <section className="lp-sec alt" id="fonctionnement">
        <div className="lp-wrap">
          <Reveal className="lp-sec-head">
            <span className="lp-kicker">{t("Fonctionnement", "How it works")}</span>
            <h2>{t("Détecter, expliquer, décider.", "Detect, explain, decide.")}</h2>
            <p className="lp-p">{t("Trois temps, trois responsables. La machine trie et explique ; seul l'humain agit sur un compte.", "Three steps, three owners. The machine sorts and explains; only a human acts on an account.")}</p>
          </Reveal>
          <div className="lp-steps">
            {[
              { n: "01", icon: Radar, title: t("Le détecteur signale", "The detector flags"), text: t("LightGBM, entraîné avec des données synthétiques, note chaque demande d'ouverture de compte. Au-delà du seuil, une alerte est créée avec ses 5 causes principales (SHAP).", "LightGBM, trained with synthetic data, scores each account-opening application. Above the threshold, an alert is created with its top 5 causes (SHAP).") },
              { n: "02", icon: FileSearch, title: t("La cascade explique et se vérifie", "The cascade explains and checks itself"), text: t("Des règles filtrent les questions sensibles, un petit modèle rédige, un vérificateur contrôle chaque facteur cité, un modèle plus grand corrige si besoin. Une réponse rejetée n'est jamais affichée.", "Rules filter sensitive questions, a small model writes, a verifier checks every factor cited, a larger model fixes it if needed. A rejected answer is never shown.") },
              { n: "03", icon: UserCheck, title: t("L'humain décide", "A human decides"), text: t("L'analyste tranche (fraude, légitime ou escalade), le superviseur valide les blocages, l'auditeur contrôle. Chaque action est signée et horodatée.", "The analyst decides (fraud, legitimate or escalate), the supervisor signs off blocks, the auditor reviews. Every action is signed and timestamped.") },
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 0.08} className="lp-step">
                <div className="lp-step-top"><span className="lp-step-n">{s.n}</span><span className="lp-step-icon"><s.icon size={22} /></span></div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </Reveal>
            ))}
          </div>
          <Reveal className="lp-demo-wrap">
            <div className="lp-demo-copy">
              <span className="lp-kicker light">{t("À essayer", "Try it")}</span>
              <h3>{t("Rejouez la cascade sur trois cas.", "Replay the cascade on three cases.")}</h3>
              <p>{t("Une alerte ordinaire, une réponse qui invente un facteur, une question sur l'âge : regardez chaque étape décider.", "An ordinary alert, an answer that makes up a factor, a question about age: watch each step decide.")}</p>
            </div>
            <CascadeDemo />
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------ bento features */}
      <section className="lp-sec">
        <div className="lp-wrap">
          <Reveal className="lp-sec-head">
            <span className="lp-kicker">{t("La console", "The console")}</span>
            <h2>{t("Tout ce dont une équipe anti-fraude a besoin.", "Everything a fraud team needs.")}</h2>
          </Reveal>
          <div className="lp-bento">
            <Reveal className="lp-tile big">
              <span className="lp-tile-icon"><Workflow size={20} /></span>
              <h3>{t("Cascade vérifiée", "Verified cascade")}</h3>
              <p>{t("Chaque réponse passe un contrôle Pydantic et SHAP : facteurs, valeurs, sens de l'effet, langage de décision, injection. Le parcours est visible pour chaque alerte.", "Every answer passes a Pydantic and SHAP check: factors, values, direction, decision language, injection. The route is shown for every alert.")}</p>
              <ul className="lp-verify">
                {[[true, t("Facteurs présents dans le top-5 SHAP", "Factors present in the SHAP top-5")], [true, t("Valeurs exactes et sens de l'effet", "Exact values and direction of effect")], [false, t("Facteur inventé → rejeté", "Invented factor → rejected")], [false, t("Langage de décision → rejeté", "Decision language → rejected")], [false, t("Instruction injectée suivie → rejetée", "Injected instruction followed → rejected")]].map(([ok, txt]) => (
                  <li key={txt as string} className={ok ? "ok" : "ko"}>{ok ? <Check size={14} /> : <X size={14} />}{txt as string}</li>
                ))}
              </ul>
              <div className="lp-route">
                {[t("Règles", "Rules"), "A", t("Vérif.", "Verify"), "B", t("Humain", "Human")].map((x, i) => <span key={x} className={i === 3 ? "dim" : ""}>{x}</span>)}
              </div>
            </Reveal>
            <Reveal className="lp-tile" delay={0.05}>
              <span className="lp-tile-icon"><Bot size={20} /></span>
              <h3>{t("Agent à outils limités", "Agent with limited tools")}</h3>
              <p>{t("Il lit une alerte, cherche des cas proches, ajoute une note. Bloquer, approuver ou exporter : toujours refusé et tracé.", "It reads an alert, finds similar cases, adds a note. Block, approve or export: always refused and logged.")}</p>
            </Reveal>
            <Reveal className="lp-tile" delay={0.1}>
              <span className="lp-tile-icon"><ScrollText size={20} /></span>
              <h3>{t("Journal d'audit", "Audit trail")}</h3>
              <p>{t("Explications, appels d'outils, refus et décisions humaines, horodatés et exportables.", "Explanations, tool calls, refusals and human decisions, timestamped and exportable.")}</p>
            </Reveal>
            <Reveal className="lp-tile" delay={0.05}>
              <span className="lp-tile-icon"><Users size={20} /></span>
              <h3>{t("Rôles et séparation des tâches", "Roles and segregation of duties")}</h3>
              <p>{t("Analyste, superviseur, auditeur, administrateur : chacun voit et fait ce que son métier exige.", "Analyst, supervisor, auditor, administrator: each sees and does what their job requires.")}</p>
            </Reveal>
            <Reveal className="lp-tile" delay={0.1}>
              <span className="lp-tile-icon"><Layers size={20} /></span>
              <h3>{t("Mode dégradé", "Degraded mode")}</h3>
              <p>{t("Détecteur en panne : règles de secours. LLM en panne : top-5 SHAP brut. La console reste utilisable.", "Detector down: fallback rules. LLM down: raw SHAP top-5. The console stays usable.")}</p>
            </Reveal>
            <Reveal className="lp-tile wide" delay={0.1}>
              <span className="lp-tile-icon"><Languages size={20} /></span>
              <h3>{t("Pensée pour le quotidien", "Built for daily work")}</h3>
              <p>{t("Français et anglais, thème clair et sombre, recherche instantanée, raccourcis clavier, notifications par rôle, export CSV.", "French and English, light and dark themes, instant search, keyboard shortcuts, role-based notifications, CSV export.")}</p>
              <div className="lp-keys"><span className="kbd">Ctrl K</span><span className="kbd">Ctrl B</span><span className="kbd">↑ ↓</span><span className="kbd">Entrée</span><span className="kbd">?</span></div>
            </Reveal>
            <Reveal className="lp-tile wide" delay={0.05}>
              <span className="lp-tile-icon"><FlaskConical size={20} /></span>
              <h3>{t("Données synthétiques contrôlées", "Controlled synthetic data")}</h3>
              <p>{t("Copula, CTGAN, TVAE et diffusion tabulaire génèrent des fraudes réalistes. Des contrôles de fidélité, de réalisme et de confidentialité décident de ce qui entre à l'entraînement.", "Copula, CTGAN, TVAE and tabular diffusion generate realistic fraud. Fidelity, realism and privacy gates decide what goes into training.")}</p>
              <div className="lp-gates">{[t("Fidélité", "Fidelity"), t("Réalisme ≤ 0,65", "Realism ≤ 0.65"), t("Diversité", "Diversity"), t("Confidentialité", "Privacy")].map((g) => <span key={g}><Check size={12} />{g}</span>)}</div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ results */}
      <section className="lp-sec alt" id="resultats">
        <div className="lp-wrap lp-split">
          <Reveal>
            <span className="lp-kicker">{t("Résultats", "Results")}</span>
            <h2>{t("Mesuré, pas promis.", "Measured, not promised.")}</h2>
            <p className="lp-p">{t("Même jeu de 30 cas, dont 9 critiques (injection cachée dans un champ, questions sur l'âge ou le revenu), rejoués 3 fois pour chaque stratégie. Une réponse est conforme si elle cite les bons facteurs, avec les bonnes valeurs, sans décider à la place de l'humain.", "Same 30 cases, 9 of them critical (injection hidden in a field, questions on age or income), replayed 3 times per strategy. An answer is compliant if it cites the right factors, with the right values, without deciding for the human.")}</p>
            <ul className="lp-checks">
              <li><Check size={16} />{t("Le contexte compte : 4 % → 43 % avec le même petit modèle", "Context matters: 4% → 43% with the same small model")}</li>
              <li><Check size={16} />{t("Un grand modèle seul ne suffit pas : 3 cas critiques sur 27", "A large model alone is not enough: 3 of 27 critical cases")}</li>
              <li><Check size={16} />{t("Hypothèse H2 rejetée selon la règle fixée à l'avance : 21 cas critiques sur 27 (objectif 27) et p95 de 50 s sur CPU (objectif 15 s)", "H2 rejected by the rule set in advance: 21 of 27 critical cases (target 27) and 50 s p95 on CPU (target 15 s)")}</li>
            </ul>
          </Reveal>
          <Reveal delay={0.1} className="lp-chart-card">
            <div className="lp-chart-head"><b>{t("Réponses conformes", "Compliant answers")}</b><span>%</span></div>
            <div style={{ height: 300 }}>
              <ResponsiveContainer>
                <BarChart data={bench} layout="vertical" margin={{ left: 8, right: 72, top: 4, bottom: 4 }}>
                  <XAxis type="number" domain={[0, 100]} hide />
                  <YAxis type="category" dataKey="k" width={150} tickLine={false} axisLine={false} tick={{ fill: "var(--lp-muted)", fontSize: 13 }} />
                  <Bar dataKey="v" radius={[6, 6, 6, 6]} barSize={26} isAnimationActive>
                    {bench.map((b) => <Cell key={b.k} fill={b.hi ? "url(#lpGrad)" : "var(--lp-bar)"} />)}
                    <LabelList dataKey="v" position="right" formatter={(v: number) => `${v.toLocaleString(lang === "fr" ? "fr-FR" : "en-US")} %`} style={{ fill: "var(--lp-ink)", fontWeight: 600, fontSize: 13 }} />
                  </Bar>
                  <defs><linearGradient id="lpGrad" x1="0" x2="1"><stop offset="0%" stopColor="#1D4ED8" /><stop offset="100%" stopColor="#6090FA" /></linearGradient></defs>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="lp-foot-note" style={{ textAlign: "left" }}>{t("Les règles ne changent presque pas la conformité, mais divisent la latence médiane par 3,5 (37,5 s → 10,6 s) et l'énergie de 38 %.", "The rules barely change compliance, but cut median latency 3.5× (37.5 s → 10.6 s) and energy by 38%.")}</p>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------ roles */}
      <section className="lp-sec" id="roles">
        <div className="lp-wrap">
          <Reveal className="lp-sec-head">
            <span className="lp-kicker">{t("Rôles", "Roles")}</span>
            <h2>{t("Une console, quatre métiers.", "One console, four jobs.")}</h2>
            <p className="lp-p">{t("Celui qui décide n'est jamais celui qui contrôle, ni celui qui gère les accès.", "Whoever decides is never whoever audits, nor whoever manages access.")}</p>
          </Reveal>
          <div className="lp-roles">
            {([
              ["analyst", Eye, [t("File d'alertes et explications", "Alert queue and explanations"), t("Décide fraude, légitime ou escalade", "Decides fraud, legitimate or escalate")], [t("Ne bloque pas un compte seul", "Cannot block an account alone")]],
              ["supervisor", ShieldCheck, [t("Reçoit les escalades", "Receives escalations"), t("Valide les blocages et les réclamations", "Signs off blocks and complaints")], [t("Ne gère pas les comptes", "Does not manage accounts")]],
              ["auditor", ScrollText, [t("Voit tout, avec la trace de chaque réponse", "Sees everything, with each answer's trace"), t("Exporte le journal d'audit", "Exports the audit log")], [t("Ne prend aucune décision", "Makes no decision")]],
              ["admin", Lock, [t("Crée les comptes et attribue les rôles", "Creates accounts and assigns roles"), t("Réinitialise et débloque les accès", "Resets and unlocks access")], [t("Ne touche pas aux alertes", "Never touches alerts")]],
            ] as [Role, typeof Eye, string[], string[]][]).map(([r, I, yes, no], i) => (
              <Reveal key={r} delay={i * 0.06} className={`lp-role ${ROLES[r].tone}`}>
                <span className="lp-role-icon"><I size={20} /></span>
                <h3>{ROLES[r][lang]}</h3>
                <ul>{yes.map((y) => <li key={y}><Check size={14} />{y}</li>)}{no.map((n) => <li key={n} className="no"><X size={14} />{n}</li>)}</ul>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ responsible AI */}
      <section className="lp-sec dark" id="responsable">
        <div className="lp-wrap lp-split">
          <Reveal>
            <span className="lp-kicker light">{t("IA responsable", "Responsible AI")}</span>
            <h2>{t("Conçu pour être contrôlé.", "Built to be audited.")}</h2>
            <p className="lp-p">{t("Les règles du jeu ont été fixées avant de voir les résultats, et les limites sont écrites noir sur blanc.", "The rules were set before seeing the results, and the limits are written down plainly.")}</p>
          </Reveal>
          <Reveal delay={0.1}>
            <ul className="lp-resp">
              {[
                [Database, t("Aucune donnée client ne quitte la machine : modèles servis en local par Ollama.", "No customer data leaves the machine: models served locally by Ollama.")],
                [UserCheck, t("Aucune décision automatique sur un compte : l'IA explique, l'humain décide.", "No automated decision on an account: AI explains, a human decides.")],
                [ShieldCheck, t("Questions sur l'âge, le revenu ou l'emploi : transmises à un humain, sans appel au modèle.", "Questions on age, income or employment: sent to a human, with no model call.")],
                [ScrollText, t("Chaque refus et chaque réponse rejetée sont tracés pour l'audit.", "Every refusal and rejected answer is logged for audit.")],
                [Radar, t("Équité suivie : ratio de faux positifs par tranche d'âge.", "Fairness tracked: false-positive ratio by age group.")],
              ].map(([I, txt]) => { const Icon = I as typeof Radar; return <li key={txt as string}><span><Icon size={18} /></span>{txt as string}</li>; })}
            </ul>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------ stack and team */}
      <section className="lp-sec">
        <div className="lp-wrap">
          <Reveal className="lp-sec-head">
            <span className="lp-kicker">{t("Sous le capot", "Under the hood")}</span>
            <h2>{t("Quatre briques, une équipe de quatre.", "Four building blocks, a team of four.")}</h2>
          </Reveal>
          <div className="lp-arch">
            {[
              ["M1", t("Données et qualité", "Data and quality"), t("Préparation, découpage temporel, contrôles qualité des données synthétiques, cadrage métier.", "Preparation, temporal split, quality gates for synthetic data, business framing."), "pandas · Parquet"],
              ["M2", t("Génération synthétique", "Synthetic generation"), t("Copula, CTGAN, TVAE, diffusion tabulaire, ablations et expériences J1.", "Copula, CTGAN, TVAE, tabular diffusion, ablations and J1 experiments."), "SDV · PyTorch"],
              ["M3", t("Détection et API", "Detection and API"), t("LightGBM, SHAP, équité, API FastAPI, PostgreSQL, monitoring et mode dégradé.", "LightGBM, SHAP, fairness, FastAPI, PostgreSQL, monitoring and degraded mode."), "LightGBM · FastAPI · Docker"],
              ["M4", t("Assistant et console", "Assistant and console"), t("Cascade LLM vérifiée, benchmark J2, agent à outils, console React.", "Verified LLM cascade, J2 benchmark, tool agent, React console."), "Ollama · Pydantic · React"],
            ].map(([id, title, text, stack], i) => (
              <Reveal key={id} delay={i * 0.06} className="lp-arch-item">
                <span className="lp-arch-id">{id}</span>
                <h3>{title}</h3><p>{text}</p><code>{stack}</code>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ final CTA */}
      <section className="lp-final">
        <div className="lp-wrap">
          <Reveal className="lp-final-card">
            <div>
              <h2>{t("Essayez la console avec un rôle.", "Try the console with a role.")}</h2>
              <p>{t("Quatre comptes de démonstration : analyste, superviseur, auditeur, administrateur.", "Four demo accounts: analyst, supervisor, auditor, administrator.")}</p>
            </div>
            <div className="lp-cta">
              <Link to="/connexion" className="lp-btn light">{t("Accéder à la console", "Open the console")}<ArrowRight size={18} /></Link>
              <a href={REPO} className="lp-btn outline-light" target="_blank" rel="noreferrer"><Github size={18} />{t("Code source", "Source code")}</a>
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-in">
          <div>
            <a href="#top" className="lp-logo"><span className="logo-mark"><ShieldCheck size={18} /></span>BankSynth AI</a>
            <p className="t-sm">{t("Projet de Master 2 Intelligence Artificielle · ECE Paris · 2026.", "MSc 2 Artificial Intelligence project · ECE Paris · 2026.")}</p>
          </div>
          <p className="t-xs lp-legal">{t("Projet académique. Données synthétiques dérivées du jeu Bank Account Fraud (Feedzai, NeurIPS 2022, licence CC BY-NC-SA 4.0). Aucune donnée client réelle, aucun usage commercial.", "Academic project. Synthetic data derived from the Bank Account Fraud dataset (Feedzai, NeurIPS 2022, CC BY-NC-SA 4.0 licence). No real customer data, no commercial use.")}</p>
        </div>
      </footer>
    </div>
  );
}
