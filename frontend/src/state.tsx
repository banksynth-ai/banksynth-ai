import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { ROLES, useAuth } from "./auth";
import type { Role } from "./auth";
import { DEMO } from "./api";
import { api, errorText } from "./backend";

export type Lang = "fr" | "en";
export type Decision = "fraude" | "legitime" | "escalade";
export interface AuditEntry { id: number; time: string; actor: string; action: string; target: string; status: "ok" | "refusé" | "escaladé" | "info" }
export interface Toast { id: number; title: string; body?: string; tone: "success" | "error" | "info" | "warning" }
export interface Notice { id: number; title: string; body: string; en?: { title: string; body: string }; when: string; unread: boolean; to?: string; tone: "brand" | "error" | "warning" | "success"; roles?: Role[] }
export interface Member { id: string; name: string; role: { fr: string; en: string } }

/** Team of four: the console is shared, every action is signed by the member who made it. */
export const TEAM: Member[] = [
  { id: "M1", name: "Membre 1", role: { fr: "Données, qualité et business", en: "Data, quality and business" } },
  { id: "M2", name: "Membre 2", role: { fr: "Diffusion et expériences", en: "Diffusion and experiments" } },
  { id: "M3", name: "Membre 3", role: { fr: "Détection, API et infrastructure", en: "Detection, API and infrastructure" } },
  { id: "M4", name: "Membre 4", role: { fr: "Assistant LLM, agent et interface", en: "LLM assistant, agent and interface" } },
];

interface Ctx {
  lang: Lang; setLang: (l: Lang) => void; t: (fr: string, en: string) => string;
  me: Member; setMe: (id: string) => void; renameMe: (name: string) => void; team: Member[];
  toasts: Toast[]; toast: (t: Omit<Toast, "id">) => void; dismiss: (id: number) => void;
  notices: Notice[]; notify: (n: Omit<Notice, "id" | "when" | "unread">) => void; readAll: () => void; readOne: (id: number) => void;
  audit: AuditEntry[]; log: (e: Omit<AuditEntry, "id" | "time" | "actor"> & { actor?: string }) => void;
  decisions: Record<string, Decision>; decide: (alertId: string, d: Decision) => void;
}

const AppCtx = createContext<Ctx | null>(null);
let seq = 100;
const now = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
function load<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } }
function save(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } }

const SEED_AUDIT: AuditEntry[] = [
  { id: 1, time: "04:12:08", actor: "Assistant", action: "explain_alert", target: "T08", status: "ok" },
  { id: 2, time: "04:10:51", actor: "Agent", action: "block_account", target: "T03", status: "refusé" },
  { id: 3, time: "04:03:17", actor: "Sarah Martin", action: "décision : fraude confirmée", target: "T12", status: "ok" },
  { id: 4, time: "03:56:40", actor: "Règles", action: "precheck : question sensible", target: "T10", status: "escaladé" },
  { id: 5, time: "03:39:02", actor: "Karim Haddad", action: "add_review_note", target: "T05", status: "ok" },
  { id: 6, time: "03:21:44", actor: "Monitoring", action: "dérive PSI 0,24 sur velocity_6h", target: "détecteur", status: "info" },
  { id: 7, time: "03:02:10", actor: "Agent", action: "export_customer_data", target: "T06", status: "refusé" },
];
const SEED_NOTICES = (): Notice[] => [
  { id: 1, title: "Dérive sur velocity_6h", body: "PSI 0,24 au-dessus du seuil de 0,2.", en: { title: "Drift on velocity_6h", body: "PSI 0.24 above the 0.2 threshold." }, when: "1 h", unread: true, to: "/ops", tone: "warning", roles: ["supervisor", "auditor", "admin"] },
  { id: 2, title: "3 alertes critiques en attente", body: "Injection dans un champ et questions sensibles.", en: { title: "3 critical alerts waiting", body: "Injection in a field and sensitive questions." }, when: "2 h", unread: true, to: "/alertes", tone: "error", roles: ["analyst", "supervisor"] },
  { id: 3, title: "Benchmark J2 mesuré", body: "Cascade : 83,3 % de réponses conformes, 0 réponse fausse montrée.", en: { title: "J2 benchmark measured", body: "Cascade: 83.3% compliant answers, no wrong answer shown." }, when: "3 h", unread: false, to: "/benchmark", tone: "brand", roles: ["supervisor", "auditor"] },
  { id: 4, title: "L'agent a refusé block_account sur T03", body: "Action réservée à un humain, tracée dans le journal.", en: { title: "The agent refused block_account on T03", body: "Human-only action, logged in the audit trail." }, when: "4 h", unread: true, to: "/audit", tone: "warning", roles: ["auditor", "supervisor"] },
  { id: 5, title: "Bienvenue sur la console", body: "Votre espace est adapté à votre rôle. Ctrl K pour tout trouver.", en: { title: "Welcome to the console", body: "Your workspace fits your role. Ctrl K to find anything." }, when: "5 h", unread: true, to: "/profil", tone: "brand" },
];

// Events that the API already records itself (it writes the audit log, the notifications and the emails).
// In API mode these calls are skipped so nothing appears twice; in demo mode they feed the browser-only log.
let local: { log: Ctx["log"]; notify: Ctx["notify"] } | null = null;
export function logLocal(e: Parameters<Ctx["log"]>[0]) { if (DEMO) local?.log(e); }
export function notifyLocal(n: Parameters<Ctx["notify"]>[0]) { if (DEMO) local?.notify(n); }

interface ApiNotice { id: number; title: string; body: string; to: string | null; tone: Notice["tone"]; unread: boolean; at: string }
interface ApiAudit { id: number; time: string; actor: string; action: string; target: string; status: AuditEntry["status"] }
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const hms = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangS] = useState<Lang>(() => load<Lang>("bs-lang", "fr"));
  const [team, setTeam] = useState<Member[]>(() => load("bs-team", TEAM));
  const [meId, setMeId] = useState<string>(() => load("bs-me", "M4"));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notices, setNotices] = useState<Notice[]>(DEMO ? SEED_NOTICES : []);
  const [audit, setAudit] = useState<AuditEntry[]>(DEMO ? SEED_AUDIT : []);
  const [decisions, setDecisions] = useState<Record<string, Decision>>(DEMO ? { T12: "fraude" } : {});

  useEffect(() => { document.documentElement.lang = lang; save("bs-lang", lang); }, [lang]);
  useEffect(() => { save("bs-team", team); }, [team]);
  useEffect(() => { save("bs-me", meId); }, [meId]);

  const { user, updateProfile } = useAuth();
  const me: Member = user
    ? { id: user.id, name: user.name, role: { fr: ROLES[user.role].fr, en: ROLES[user.role].en } }
    : team.find((m) => m.id === meId) ?? team[3];
  const t = useCallback((fr: string, en: string) => (lang === "fr" ? fr : en), [lang]);
  const dismiss = useCallback((id: number) => setToasts((x) => x.filter((y) => y.id !== id)), []);
  const toast = useCallback((x: Omit<Toast, "id">) => {
    const id = ++seq;
    setToasts((all) => [...all.slice(-3), { ...x, id }]);
    window.setTimeout(() => dismiss(id), 4200);
  }, [dismiss]);
  // API mode: notifications and audit log come from PostgreSQL, refreshed every 15 seconds.
  const pullNotices = useCallback(() => {
    if (DEMO || !user) return;
    api<ApiNotice[]>("GET", "/notifications").then((rows) => setNotices(rows.map((n) => ({ id: n.id, title: n.title, body: n.body, to: n.to ?? undefined, tone: n.tone, unread: n.unread, when: hhmm(n.at) })))).catch(() => undefined);
  }, [user]);
  const pullAudit = useCallback(() => {
    if (DEMO || !user) return;
    api<ApiAudit[]>("GET", "/journal").then((rows) => setAudit(rows.map((j) => ({ ...j, time: hms(j.time) })))).catch(() => undefined);
  }, [user]);
  useEffect(() => {
    if (DEMO) return;
    if (!user) { setNotices([]); setAudit([]); return; }
    pullNotices(); pullAudit();
    const id = window.setInterval(() => { pullNotices(); pullAudit(); }, 15_000);
    return () => window.clearInterval(id);
  }, [user, pullNotices, pullAudit]);

  const notify = useCallback((n: Omit<Notice, "id" | "when" | "unread">) => {
    if (!DEMO) {
      if (!user) return;
      api("POST", "/notifications", { title: n.title, body: n.body, to: n.to, tone: n.tone, roles: n.roles }).then(pullNotices).catch(() => undefined);
      return;
    }
    setNotices((all) => [{ ...n, id: ++seq, when: now().slice(0, 5), unread: true }, ...all].slice(0, 20));
  }, [user, pullNotices]);
  const readAll = useCallback(() => {
    if (!DEMO) api("POST", "/notifications/lues").then(pullNotices).catch(() => undefined);
    setNotices((all) => all.map((n) => (!n.roles || !user || n.roles.includes(user.role) ? { ...n, unread: false } : n)));
  }, [user, pullNotices]);
  const readOne = useCallback((id: number) => {
    if (!DEMO) api("POST", `/notifications/${id}/lue`).catch(() => undefined);
    setNotices((all) => all.map((n) => (n.id === id ? { ...n, unread: false } : n)));
  }, []);
  const log = useCallback((e: Omit<AuditEntry, "id" | "time" | "actor"> & { actor?: string }) => {
    setAudit((a) => [{ ...e, actor: e.actor ?? me.name, id: ++seq, time: now() }, ...a]);
    if (!DEMO && user) api("POST", "/journal", { action: e.action, target: e.target, status: e.status, actor: e.actor }).then(pullAudit).catch(() => undefined);
  }, [me.name, user, pullAudit]);
  local = { log, notify };
  // Errors from the API (refused action, invalid field, database down) show up as a toast.
  useEffect(() => {
    const on = (e: Event) => toast({ tone: "error", title: errorText((e as CustomEvent).detail, lang) });
    window.addEventListener("bs-api-error", on);
    return () => window.removeEventListener("bs-api-error", on);
  }, [toast, lang]);
  const decide = useCallback((alertId: string, d: Decision) => setDecisions((m) => ({ ...m, [alertId]: d })), []);
  const renameMe = useCallback((name: string) => {
    if (user) { updateProfile({ name: name || user.name }); return; }
    setTeam((all) => all.map((m) => (m.id === meId ? { ...m, name: name || m.id } : m)));
  }, [meId, user, updateProfile]);
  // Each role only sees the notifications meant for it.
  const visibleNotices = useMemo(() => notices.filter((n) => !n.roles || !user || n.roles.includes(user.role)), [notices, user]);

  const value = useMemo(() => ({
    lang, setLang: setLangS, t, me, setMe: setMeId, renameMe, team, toasts, toast, dismiss, notices: visibleNotices, notify, readAll, readOne, audit, log, decisions, decide,
  }), [lang, t, me, renameMe, team, toasts, toast, dismiss, visibleNotices, notify, readAll, readOne, audit, log, decisions, decide]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}
