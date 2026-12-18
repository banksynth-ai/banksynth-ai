// Public home page. Dark, cinematic banking look with real photography (Unsplash licence, see assets/img/CREDITS.md).
import type { MouseEvent as ReactMouseEvent } from "react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, XAxis, YAxis } from "recharts";
import {
  ArrowRight, ArrowUpRight, Bot, Check, Database, Eye, FileSearch, Github, Languages, Layers, Lock, Radar,
  ScrollText, ShieldCheck, Sparkles, UserCheck, Users, X,
} from "lucide-react";
import CascadeDemo from "../components/CascadeDemo";
import { ROLES } from "../auth";
import type { Role } from "../auth";
import { useApp } from "../state";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "../home.css";
import imgHero from "../assets/img/hero.webp";
import imgMap from "../assets/img/fraudmap.webp";
import imgCharts from "../assets/img/charts.webp";
import imgOffice from "../assets/img/office.webp";
import imgAnalyst from "../assets/img/analyst.webp";
import imgTeam from "../assets/img/team.webp";
import imgWorker from "../assets/img/worker.webp";
import imgLock from "../assets/img/lock.webp";
import imgCard from "../assets/img/card.webp";
import imgWaves from "../assets/img/waves.webp";

const STACK = ["LightGBM", "SHAP", "Ollama", "Mistral 7B", "Qwen 2.5", "FastAPI", "PostgreSQL", "Docker", "React", "CodeCarbon"];
const REPO = "https://github.com/banksynth-ai/banksynth-ai";

/** Counts up to the figure when it scrolls into view (the text keeps its format: "83,3 %", "21 / 27"). */
function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(value.replace(/\d/g, "0"));
  useEffect(() => {
    const el = ref.current;
    const nums = value.match(/\d+([.,]\d+)?/g);
    if (!el || !nums || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(value); return; }
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 1400);
        const ease = 1 - Math.pow(1 - k, 3);
        let i = 0;
        setShown(value.replace(/\d+([.,]\d+)?/g, (m) => {
          const sep = m.includes(",") ? "," : ".";
          const dec = m.split(/[.,]/)[1]?.length ?? 0;
          const target = parseFloat(nums[i++].replace(",", "."));
          return (target * ease).toFixed(dec).replace(".", sep);
        }));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);
  return <b ref={ref}>{shown}</b>;
}

function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.6, delay, ease: [0.2, 0.7, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}

export default function Landing() {
  const { t, lang, setLang } = useApp();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const fr = lang === "fr";

  const bench = [
    { k: t("Prompt seul", "Prompt only"), v: 4.4 },
    { k: t("Petit modèle seul", "Small model alone"), v: 43.3 },
    { k: t("Grand modèle seul", "Large model alone"), v: 57.8 },
    { k: t("Cascade sans règles", "Cascade without rules"), v: 80.0 },
    { k: t("Cascade vérifiée", "Verified cascade"), v: 83.3, hi: true },
  ];

  // The console uses hash routing (#/connexion), so "#produit" would be read as a route and send
  // visitors to the sign-in page. In-page links are intercepted here and scroll to their section.
  const scrollTo = (e: ReactMouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href");
    if (!href || !href.startsWith("#") || href.startsWith("#/")) return;
    e.preventDefault();
    const target = document.getElementById(href.slice(1));
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: href === "#top" ? 0 : target.getBoundingClientRect().top + window.scrollY - 84, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className="hp" onClick={scrollTo}>
      {/* ---------------- navigation ---------------- */}
      <header className={`hp-nav ${scrolled ? "on" : ""}`}>
        <div className="hp-wrap hp-nav-in">
          <a href="#top" className="hp-logo"><span className="hp-mark"><ShieldCheck size={17} /></span>BankSynth</a>
          <nav className="hp-pill" aria-label={t("Sections", "Sections")}>
            <a href="#produit">{t("Produit", "Product")}</a>
            <a href="#fonctionnement">{t("Fonctionnement", "How it works")}</a>
            <a href="#resultats">{t("Résultats", "Results")}</a>
            <a href="#roles">{t("Rôles", "Roles")}</a>
            <a href="#securite">{t("Sécurité", "Security")}</a>
          </nav>
          <div className="hp-nav-r">
            <button className="hp-lang" onClick={() => setLang(fr ? "en" : "fr")} aria-label={t("Changer de langue", "Change language")}><Languages size={16} />{lang.toUpperCase()}</button>
            <Link to="/connexion" className="hp-btn sm">{t("Espace collaborateur", "Staff sign-in")}</Link>
          </div>
        </div>
      </header>

      {/* ---------------- hero ---------------- */}
      <section className="hp-hero" id="top" onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}>
        <div className="hp-spot" aria-hidden="true" />
        <img className="hp-hero-img" src={imgHero} alt="" aria-hidden="true" />
        <div className="hp-hero-beam" aria-hidden="true" />
        <div className="hp-wrap hp-hero-in">
          <motion.span className="hp-chip" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><i />{t("Console anti-fraude · banque de détail", "Fraud console · retail banking")}</motion.span>
          <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.7 }}>
            {t("Chaque alerte de fraude,", "Every fraud alert,")}<br /><em>{t("expliquée.", "explained.")}</em> {t("Jamais inventée.", "Never made up.")}
          </motion.h1>
          <motion.p className="hp-lead" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.7 }}>
            {t("BankSynth AI repère les ouvertures de compte suspectes, explique chaque alerte avec ses vraies causes grâce à des modèles de langage locaux, et laisse toujours la décision à un humain.",
              "BankSynth AI spots suspicious account openings, explains every alert with its real causes using local language models, and always leaves the decision to a human.")}
          </motion.p>
          <motion.div className="hp-cta" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.7 }}>
            <Link to="/connexion" className="hp-btn">{t("Accéder à la console", "Open the console")}<ArrowRight size={18} /></Link>
            <a href="#fonctionnement" className="hp-btn ghost">{t("Découvrir la plateforme", "Explore the platform")}</a>
          </motion.div>
          <motion.div className="hp-stats" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45, duration: 0.8 }}>
            {[
              [fr ? "83,3 %" : "83.3%", t("réponses conformes", "compliant answers")],
              ["0", t("réponse fausse montrée", "wrong answers shown")],
              ["21 / 27", t("cas critiques réussis", "critical cases passed")],
              ["100 %", t("modèles hébergés en local", "models hosted locally")],
            ].map(([v, l]) => <div key={l}><CountUp value={v} /><span>{l}</span></div>)}
          </motion.div>
          <div className="hp-stack" aria-label={t("Technologies", "Technologies")}>
            <span>{t("Construit avec", "Built with")}</span>
            <div className="hp-marquee"><div>
              {[...STACK, ...STACK].map((x, i) => <b key={i} aria-hidden={i >= STACK.length}>{x}</b>)}
            </div></div>
          </div>
        </div>
      </section>

      {/* ---------------- problem ---------------- */}
      <section className="hp-sec" id="produit">
        <div className="hp-wrap hp-split">
          <Reveal>
            <span className="hp-kicker">{t("Le problème", "The problem")}</span>
            <h2>{t("Un score ne dit pas", "A score doesn't say")} <em>{t("pourquoi.", "why.")}</em></h2>
            <p className="hp-p">{t("Réglé à 5 % de faux positifs, le détecteur lève environ 6 000 alertes par mois. Face à un « 0,99 », l'analyste doit retrouver seul les raisons, et un chatbot classique invente volontiers des causes plausibles mais fausses.",
              "Tuned at a 5% false-positive rate, the detector raises about 6,000 alerts a month. Facing a “0.99”, the analyst digs up the reasons alone, and a plain chatbot happily makes up plausible but wrong causes.")}</p>
            <ul className="hp-list">
              <li><Check size={16} />{t("La raison, prouvée par les contributions SHAP", "The reason, backed by SHAP contributions")}</li>
              <li><Check size={16} />{t("Un vérificateur qui bloque toute réponse fausse", "A verifier that blocks any wrong answer")}</li>
              <li><Check size={16} />{t("Une décision humaine, signée et tracée", "A human decision, signed and logged")}</li>
            </ul>
          </Reveal>
          <Reveal delay={0.1} className="hp-photo-card">
            <img src={imgMap} alt={t("Écran de suivi des fraudes dans un centre d'opérations", "Fraud monitoring screen in an operations centre")} loading="lazy" />
            <div className="hp-glass g1"><span className="hp-tag red"><X size={12} />{t("Sans explication", "No explanation")}</span><b className="hp-score">0.99</b><small>{t("score de risque", "risk score")}</small></div>
            <div className="hp-glass g2"><span className="hp-tag green"><Check size={12} />{t("Réponse vérifiée", "Verified answer")}</span><p>{t("« Le nom ressemble très peu à l'email (0,03), ce qui augmente le risque… »", "“The name barely matches the email (0.03), which raises the risk…”")}</p></div>
          </Reveal>
        </div>
      </section>

      {/* ---------------- how it works ---------------- */}
      <section className="hp-sec" id="fonctionnement">
        <div className="hp-wrap">
          <Reveal className="hp-head center">
            <span className="hp-kicker">{t("Fonctionnement", "How it works")}</span>
            <h2>{t("Détecter, expliquer,", "Detect, explain,")} <em>{t("décider.", "decide.")}</em></h2>
            <p className="hp-p">{t("Trois temps, trois responsables. La machine trie et explique ; seul l'humain agit sur un compte.", "Three steps, three owners. The machine sorts and explains; only a human acts on an account.")}</p>
          </Reveal>
          <div className="hp-steps">
            {[
              { n: "01", img: imgCharts, icon: Radar, title: t("Le détecteur signale", "The detector flags"), text: t("LightGBM note chaque demande d'ouverture de compte. Au-delà du seuil, une alerte naît avec ses 5 causes principales.", "LightGBM scores every account-opening application. Above the threshold, an alert is born with its top 5 causes.") },
              { n: "02", img: imgOffice, icon: FileSearch, title: t("La cascade explique", "The cascade explains"), text: t("Règles, petit modèle, vérificateur, grand modèle si besoin. Une réponse rejetée n'est jamais affichée.", "Rules, small model, verifier, large model if needed. A rejected answer is never shown.") },
              { n: "03", img: imgAnalyst, icon: UserCheck, title: t("L'humain décide", "A human decides"), text: t("L'analyste tranche, le superviseur valide les blocages, l'auditeur contrôle. Tout est signé et horodaté.", "The analyst decides, the supervisor signs off blocks, the auditor reviews. Everything is signed and timestamped.") },
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 0.08} className="hp-step">
                <div className="hp-step-img"><img src={s.img} alt="" loading="lazy" /><span className="hp-step-n">{s.n}</span></div>
                <div className="hp-step-body"><span className="hp-ico"><s.icon size={18} /></span><h3>{s.title}</h3><p>{s.text}</p></div>
              </Reveal>
            ))}
          </div>

          <Reveal className="hp-demo" >
            <img className="hp-demo-bg" src={imgWaves} alt="" aria-hidden="true" />
            <div className="hp-demo-copy">
              <span className="hp-kicker">{t("À essayer", "Try it")}</span>
              <h3>{t("Rejouez la cascade sur trois cas.", "Replay the cascade on three cases.")}</h3>
              <p>{t("Une alerte ordinaire, une réponse qui invente un facteur, une question sur l'âge : regardez chaque étape décider.", "An ordinary alert, an answer that makes up a factor, a question about age: watch each step decide.")}</p>
            </div>
            <CascadeDemo />
          </Reveal>
        </div>
      </section>

      {/* ---------------- capabilities bento ---------------- */}
      <section className="hp-sec">
        <div className="hp-wrap">
          <Reveal className="hp-head center">
            <span className="hp-kicker">{t("La plateforme", "The platform")}</span>
            <h2>{t("Conçue pour une", "Built for a")} <em>{t("équipe anti-fraude.", "fraud team.")}</em></h2>
          </Reveal>
          <div className="hp-bento">
            <Reveal className="hp-tile tall photo">
              <img src={imgCard} alt="" loading="lazy" />
              <div className="hp-tile-over"><span className="hp-ico"><Layers size={18} /></span><h3>{t("Ouvertures de compte", "Account openings")}</h3><p>{t("Entraîné sur un million de demandes (jeu Bank Account Fraud, NeurIPS 2022) et des fraudes synthétiques contrôlées.", "Trained on a million applications (Bank Account Fraud dataset, NeurIPS 2022) and controlled synthetic fraud.")}</p></div>
            </Reveal>
            <Reveal className="hp-tile wide" delay={0.05}>
              <span className="hp-ico"><ShieldCheck size={18} /></span>
              <h3>{t("Cascade vérifiée", "Verified cascade")}</h3>
              <p>{t("Chaque réponse passe un contrôle Pydantic et SHAP : facteurs, valeurs, sens de l'effet, langage de décision, injection.", "Every answer passes a Pydantic and SHAP check: factors, values, direction, decision language, injection.")}</p>
              <div className="hp-route">{[t("Règles", "Rules"), "A", t("Vérif.", "Verify"), "B", t("Humain", "Human")].map((x, i) => <span key={x} className={i === 3 ? "dim" : ""}>{x}</span>)}</div>
            </Reveal>
            <Reveal className="hp-tile" delay={0.1}><span className="hp-ico"><Bot size={18} /></span><h3>{t("Agent à outils limités", "Agent with limited tools")}</h3><p>{t("Bloquer, approuver, exporter : toujours refusé et tracé.", "Block, approve, export: always refused and logged.")}</p></Reveal>
            <Reveal className="hp-tile" delay={0.15}><span className="hp-ico"><ScrollText size={18} /></span><h3>{t("Journal d'audit", "Audit trail")}</h3><p>{t("Chaque explication, refus et décision, horodaté et exportable.", "Every explanation, refusal and decision, timestamped and exportable.")}</p></Reveal>
            <Reveal className="hp-tile" delay={0.05}><span className="hp-ico"><Users size={18} /></span><h3>{t("Quatre rôles", "Four roles")}</h3><p>{t("Analyste, superviseur, auditeur, administrateur : séparation des tâches.", "Analyst, supervisor, auditor, administrator: segregation of duties.")}</p></Reveal>
            <Reveal className="hp-tile" delay={0.1}><span className="hp-ico"><Database size={18} /></span><h3>{t("Mode dégradé", "Degraded mode")}</h3><p>{t("Panne du détecteur ou du LLM : la console reste utilisable.", "Detector or LLM down: the console stays usable.")}</p></Reveal>
          </div>
        </div>
      </section>

      {/* ---------------- results ---------------- */}
      <section className="hp-sec" id="resultats">
        <div className="hp-wrap hp-split">
          <Reveal>
            <span className="hp-kicker">{t("Résultats", "Results")}</span>
            <h2>{t("Mesuré,", "Measured,")} <em>{t("pas promis.", "not promised.")}</em></h2>
            <p className="hp-p">{t("30 cas, dont 9 critiques (injection cachée, questions sur l'âge ou le revenu), rejoués 3 fois par stratégie sur un portable, avec CodeCarbon pour l'énergie.", "30 cases, 9 of them critical (hidden injection, questions on age or income), replayed 3 times per strategy on a laptop, with CodeCarbon for energy.")}</p>
            <ul className="hp-list">
              <li><Check size={16} />{t("Le contexte compte : 4 % → 43 % avec le même petit modèle", "Context matters: 4% → 43% with the same small model")}</li>
              <li><Check size={16} />{t("Les règles divisent la latence médiane par 3,5", "The rules cut median latency 3.5×")}</li>
              <li><Check size={16} />{t("Limites écrites : 21 cas critiques sur 27, p95 de 50 s sur CPU", "Limits stated: 21 of 27 critical cases, 50 s p95 on CPU")}</li>
            </ul>
          </Reveal>
          <Reveal delay={0.1} className="hp-chart">
            <div className="hp-chart-head"><b>{t("Réponses conformes", "Compliant answers")}</b><span>{t("mesuré le 12/12/2026", "measured 12/12/2026")}</span></div>
            <div style={{ height: 300 }}>
              <ResponsiveContainer>
                <BarChart data={bench} layout="vertical" margin={{ left: 8, right: 96, top: 4, bottom: 4 }}>
                  <XAxis type="number" domain={[0, 100]} hide />
                  <YAxis type="category" dataKey="k" width={150} tickLine={false} axisLine={false} tick={{ fill: "#94A3B8", fontSize: 13 }} />
                  <Bar dataKey="v" radius={[6, 6, 6, 6]} barSize={24}>
                    {bench.map((b) => <Cell key={b.k} fill={b.hi ? "url(#hpGrad)" : "#1E293B"} />)}
                    <LabelList dataKey="v" position="right" formatter={(v: number) => `${v.toLocaleString(fr ? "fr-FR" : "en-US")} %`} style={{ fill: "#E2E8F0", fontWeight: 600, fontSize: 13 }} />
                  </Bar>
                  <defs><linearGradient id="hpGrad" x1="0" x2="1"><stop offset="0%" stopColor="#2563EB" /><stop offset="100%" stopColor="#5EEAD4" /></linearGradient></defs>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------- roles ---------------- */}
      <section className="hp-sec" id="roles">
        <div className="hp-wrap">
          <Reveal className="hp-head center">
            <span className="hp-kicker">{t("Rôles", "Roles")}</span>
            <h2>{t("Une console,", "One console,")} <em>{t("quatre métiers.", "four jobs.")}</em></h2>
            <p className="hp-p">{t("Celui qui décide n'est jamais celui qui contrôle, ni celui qui gère les accès.", "Whoever decides is never whoever audits, nor whoever manages access.")}</p>
          </Reveal>
          <div className="hp-roles">
            {([
              ["analyst", imgAnalyst, Eye, [t("Traite la file d'alertes", "Works the alert queue"), t("Décide ou escalade", "Decides or escalates")]],
              ["supervisor", imgTeam, ShieldCheck, [t("Valide les blocages", "Signs off blocks"), t("Traite les réclamations", "Handles complaints")]],
              ["auditor", imgOffice, ScrollText, [t("Voit tout, ne modifie rien", "Sees all, edits nothing"), t("Exporte le journal", "Exports the log")]],
              ["admin", imgWorker, Lock, [t("Gère comptes et accès", "Manages accounts and access"), t("Surveille la plateforme", "Monitors the platform")]],
            ] as [Role, string, typeof Eye, string[]][]).map(([r, img, I, pts], i) => (
              <Reveal key={r} delay={i * 0.06} className="hp-role">
                <div className="hp-role-img"><img src={img} alt="" loading="lazy" /></div>
                <div className="hp-role-body">
                  <span className="hp-ico"><I size={18} /></span>
                  <h3>{ROLES[r][lang]}</h3>
                  <ul>{pts.map((p) => <li key={p}><Check size={14} />{p}</li>)}</ul>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- security ---------------- */}
      <section className="hp-sec" id="securite">
        <div className="hp-wrap hp-split rev">
          <Reveal className="hp-photo-card tall">
            <img src={imgLock} alt={t("Cadenas sur un clavier, symbole de sécurité", "Padlock on a keyboard, a symbol of security")} loading="lazy" />
          </Reveal>
          <Reveal delay={0.1}>
            <span className="hp-kicker">{t("Sécurité et IA responsable", "Security and responsible AI")}</span>
            <h2>{t("Conçu pour être", "Built to be")} <em>{t("contrôlé.", "audited.")}</em></h2>
            <ul className="hp-sec-list">
              {[
                [Database, t("Aucune donnée client ne quitte la machine : modèles servis en local.", "No customer data leaves the machine: models served locally.")],
                [UserCheck, t("Aucune décision automatique sur un compte.", "No automated decision on an account.")],
                [ShieldCheck, t("Âge, revenu, emploi : question transmise à un humain, sans appel au modèle.", "Age, income, employment: question sent to a human, with no model call.")],
                [Lock, t("Accès par rôle, verrouillage après 3 échecs, session expirée après 15 minutes.", "Role-based access, lock-out after 3 failures, session expiry after 15 minutes.")],
                [Radar, t("Équité suivie : ratio de faux positifs par tranche d'âge.", "Fairness tracked: false-positive ratio by age group.")],
              ].map(([I, txt]) => { const Icon = I as typeof Radar; return <li key={txt as string}><span><Icon size={16} /></span>{txt as string}</li>; })}
            </ul>
          </Reveal>
        </div>
      </section>

      {/* ---------------- final CTA ---------------- */}
      <section className="hp-final">
        <div className="hp-wrap">
          <Reveal className="hp-final-card">
            <img src={imgWaves} alt="" aria-hidden="true" />
            <div className="hp-final-in">
              <Sparkles size={22} />
              <h2>{t("Essayez la console", "Try the console")} <em>{t("avec un rôle.", "with a role.")}</em></h2>
              <p>{t("Quatre comptes de démonstration : analyste, superviseur, auditeur, administrateur.", "Four demo accounts: analyst, supervisor, auditor, administrator.")}</p>
              <div className="hp-cta">
                <Link to="/connexion" className="hp-btn">{t("Accéder à la console", "Open the console")}<ArrowRight size={18} /></Link>
                <a href={REPO} className="hp-btn ghost" target="_blank" rel="noreferrer"><Github size={18} />{t("Code source", "Source code")}<ArrowUpRight size={16} /></a>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="hp-footer">
        <div className="hp-wrap hp-footer-in">
          <div>
            <a href="#top" className="hp-logo"><span className="hp-mark"><ShieldCheck size={17} /></span>BankSynth</a>
            <p>{t("Projet de Master 2 Intelligence Artificielle · ECE Paris · 2026.", "MSc 2 Artificial Intelligence project · ECE Paris · 2026.")}</p>
          </div>
          <p className="hp-legal">{t("Projet académique, aucun usage commercial. Données dérivées du jeu Bank Account Fraud (Feedzai, NeurIPS 2022, licence CC BY-NC-SA 4.0), aucune donnée client réelle. Photos : Unsplash.", "Academic project, no commercial use. Data derived from the Bank Account Fraud dataset (Feedzai, NeurIPS 2022, CC BY-NC-SA 4.0), no real customer data. Photos: Unsplash.")}</p>
        </div>
      </footer>
    </div>
  );
}
