// Demo authentication and role-based access control (RBAC).
// Everything runs in the browser: accounts live in localStorage, passwords are stored as SHA-256 hashes,
// the session lives in sessionStorage. It shows the workflow of a bank's internal tool; a real deployment
// needs the same rules enforced by the API (JWT, hashed passwords server-side).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { DEMO } from "./api";
import { api, ApiError, hasToken, setToken } from "./backend";
import { resetCollections } from "./store";

export type Role = "analyst" | "supervisor" | "auditor" | "admin";
export type Page = "dashboard" | "alertes" | "escalades" | "reclamations" | "assistant" | "lab" | "benchmark" | "ops" | "systeme" | "audit" | "annonces" | "parametres" | "admin" | "profil";
export type Action = "decide" | "explain" | "block" | "export_audit" | "manage_users" | "edit_settings" | "simulate_outage" | "view_all_audit";

export const ROLES: Record<Role, { fr: string; en: string; tone: "brand" | "blue" | "warning" | "success"; descFr: string; descEn: string }> = {
  analyst: { fr: "Analyste", en: "Analyst", tone: "brand", descFr: "Traite les alertes et décide", descEn: "Works the alerts and decides" },
  supervisor: { fr: "Superviseur", en: "Supervisor", tone: "blue", descFr: "Valide les escalades et les blocages", descEn: "Signs off escalations and blocks" },
  auditor: { fr: "Auditeur", en: "Auditor", tone: "warning", descFr: "Contrôle tout, en lecture seule", descEn: "Reviews everything, read-only" },
  admin: { fr: "Administrateur", en: "Administrator", tone: "success", descFr: "Gère les comptes et la plateforme", descEn: "Manages accounts and the platform" },
};

/** Which pages each role sees. The auditor sees business pages but cannot act on them. */
export const PAGES: Record<Page, Role[]> = {
  dashboard: ["analyst", "supervisor", "auditor", "admin"],
  alertes: ["analyst", "supervisor", "auditor"],
  escalades: ["analyst", "supervisor", "auditor"],
  reclamations: ["analyst", "supervisor", "auditor"],
  assistant: ["analyst", "supervisor"],
  lab: ["supervisor", "auditor"],
  benchmark: ["supervisor", "auditor"],
  ops: ["supervisor", "auditor"],
  systeme: ["admin"],
  audit: ["analyst", "supervisor", "auditor", "admin"],
  parametres: ["analyst", "supervisor", "auditor", "admin"],
  annonces: ["admin"],
  admin: ["admin"],
  profil: ["analyst", "supervisor", "auditor", "admin"],
};

/** Segregation of duties: who decides is never who audits or who manages accounts. */
export const ACTIONS: Record<Action, Role[]> = {
  explain: ["analyst", "supervisor"],
  decide: ["analyst", "supervisor"],
  block: ["supervisor"],
  export_audit: ["auditor", "admin"],
  view_all_audit: ["supervisor", "auditor", "admin"],
  manage_users: ["admin"],
  edit_settings: ["admin"],
  simulate_outage: ["admin"],
};

export interface User {
  id: string; name: string; email: string; role: Role; team: string;
  hash?: string; status: "active" | "locked" | "disabled"; failed: number; mustChange: boolean;
  lastLogin?: string; createdAt: string; photo?: string; phone?: string;
}
export interface ResetRequest { id: number; email: string; userId?: string; at: string; status: "pending" | "done" | "unknown" }
export interface LoginEvent { id: number; at: string; email: string; ok: boolean; reason?: string }
export type LoginResult = { ok: true; user: User } | { ok: false; reason: "unknown" | "bad_password" | "locked" | "disabled" | "offline"; left?: number };
export interface OutboxItem { id: number; to: string; subject: string; type: string; status: "envoye" | "echec" | "non_configure" | "en_attente"; error?: string | null; at: string }
export interface Colleague { id: string; name: string; role: Role; photo?: string | null }
export type ResetResult = { ok: true; email?: string } | { ok: false; reason: "invalid_link" | "weak" | "offline"; errors?: string[] };

/** Security policy, editable by the administrator (Administration → Sécurité). */
export interface Policy { maxFailed: number; idleMinutes: number; minLength: number; forceChangeOnReset: boolean; passwordDays: number }
export const DEFAULT_POLICY: Policy = { maxFailed: 3, idleMinutes: 15, minLength: 10, forceChangeOnReset: true, passwordDays: 90 };
let serverPolicy: Policy | null = null; // API mode: policy read from the database
export function getPolicy(): Policy {
  if (serverPolicy) return serverPolicy;
  try { return { ...DEFAULT_POLICY, ...JSON.parse(localStorage.getItem("bs-policy") ?? "{}") }; } catch { return DEFAULT_POLICY; }
}
export function savePolicy(p: Policy) {
  if (!DEMO) { serverPolicy = p; api("PUT", "/admin/politique", p).catch(() => undefined); return; }
  try { localStorage.setItem("bs-policy", JSON.stringify(p)); } catch { /* ignore */ }
}
export const IDLE_MINUTES = DEFAULT_POLICY.idleMinutes;

/** Demo passwords: shown on the sign-in page, on purpose. */
export const DEMO_ACCOUNTS: { email: string; password: string; role: Role }[] = [
  { email: "analyste@banksynth.demo", password: "Analyste#2026", role: "analyst" },
  { email: "superviseur@banksynth.demo", password: "Superviseur#2026", role: "supervisor" },
  { email: "auditeur@banksynth.demo", password: "Auditeur#2026", role: "auditor" },
  { email: "admin@banksynth.demo", password: "Admin#2026", role: "admin" },
];
const SEED_PEOPLE: { id: string; name: string; team: string; role: Role }[] = [
  { id: "U1", name: "Sarah Martin", team: "Anti-fraude · ouverture de compte", role: "analyst" },
  { id: "U2", name: "Karim Haddad", team: "Anti-fraude · ouverture de compte", role: "supervisor" },
  { id: "U3", name: "Léa Dubois", team: "Contrôle interne", role: "auditor" },
  { id: "U4", name: "Thomas Leroy", team: "DSI · plateforme", role: "admin" },
];

export async function sha256(text: string): Promise<string> {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    // Non-secure context (plain http on a LAN): weak fallback, demo only.
    let h = 5381;
    for (const c of text) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
    return "fallback-" + (h >>> 0).toString(16);
  }
}

/** Password rules shown live in the form. */
export function passwordChecks(pw: string) {
  return [
    { ok: pw.length >= getPolicy().minLength, fr: `${getPolicy().minLength} caractères minimum`, en: `At least ${getPolicy().minLength} characters` },
    { ok: /[A-Z]/.test(pw) && /[a-z]/.test(pw), fr: "Majuscules et minuscules", en: "Upper and lower case" },
    { ok: /\d/.test(pw), fr: "Au moins un chiffre", en: "At least one digit" },
    { ok: /[^A-Za-z0-9]/.test(pw), fr: "Au moins un symbole", en: "At least one symbol" },
  ];
}

export function tempPassword(): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ", b = "abcdefghijkmnpqrstuvwxyz", d = "23456789", s = "#@!?%";
  const pick = (set: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => set[x % set.length]).join("");
  return pick(a, 2) + pick(b, 5) + pick(d, 3) + pick(s, 1);
}

const stamp = () => new Date().toISOString();
function load<T>(k: string, d: T, store: Storage = localStorage): T {
  try { const v = store.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; }
}
function save(k: string, v: unknown, store: Storage = localStorage) { try { store.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } }
function drop(k: string, store: Storage) { try { store.removeItem(k); } catch { /* ignore */ } }
let seq = Date.now();

interface AuthCtx {
  /** "api" = accounts in PostgreSQL through FastAPI ; "demo" = accounts in this browser */
  mode: "api" | "demo";
  ready: boolean;
  /** API mode: emails sent by the platform, SMTP status, colleagues directory */
  emails: OutboxItem[];
  smtp: { configured: boolean; host: string | null } | null;
  directory: Colleague[];
  refresh: () => void;
  checkResetLink: (token: string) => Promise<{ email: string; name: string; type: "reinit" | "invitation" } | null>;
  resetWithLink: (token: string, password: string) => Promise<ResetResult>;
  user: User | null;
  users: User[];
  requests: ResetRequest[];
  history: LoginEvent[];
  expired: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  logout: (why?: "user" | "idle") => void;
  requestReset: (email: string) => Promise<void> | void;
  changePassword: (current: string, next: string) => Promise<boolean>;
  /** Admin actions */
  resetPassword: (userId: string) => Promise<string>;
  setStatus: (userId: string, status: User["status"]) => void;
  setRole: (userId: string, role: Role) => void;
  addUser: (u: { name: string; email: string; role: Role; team: string }) => Promise<string>;
  updateProfile: (patch: Partial<Pick<User, "name" | "team" | "photo" | "phone">>) => void;
  updateUser: (userId: string, patch: Partial<Pick<User, "name" | "email" | "team" | "role" | "phone">>) => void;
  deleteUser: (userId: string) => void;
  can: (a: Action) => boolean;
  sees: (p: Page) => boolean;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  return DEMO ? <LocalAuthProvider>{children}</LocalAuthProvider> : <ApiAuthProvider>{children}</ApiAuthProvider>;
}

function LocalAuthProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<User[]>(() => load<User[]>("bs-users", []));
  const [requests, setRequests] = useState<ResetRequest[]>(() => load<ResetRequest[]>("bs-reset-requests", []));
  const [history, setHistory] = useState<LoginEvent[]>(() => load<LoginEvent[]>("bs-logins", []));
  const [sessionId, setSessionId] = useState<string | null>(() => load<{ id: string } | null>("bs-session", null, sessionStorage)?.id ?? null);
  const [ready, setReady] = useState(false);
  const [expired, setExpired] = useState(false);
  const lastActive = useRef(Date.now());

  // First visit: create the four demo accounts with hashed passwords.
  useEffect(() => {
    (async () => {
      if (!load<User[]>("bs-users", []).length) {
        const seeded: User[] = await Promise.all(SEED_PEOPLE.map(async (p) => {
          const acc = DEMO_ACCOUNTS.find((a) => a.role === p.role)!;
          return { ...p, email: acc.email, hash: await sha256(acc.password), status: "active", failed: 0, mustChange: false, createdAt: stamp() } as User;
        }));
        setUsers(seeded);
      }
      setReady(true);
    })();
  }, []);
  useEffect(() => { if (users.length) save("bs-users", users); }, [users]);
  useEffect(() => { save("bs-reset-requests", requests); }, [requests]);
  useEffect(() => { save("bs-logins", history.slice(0, 200)); }, [history]);
  useEffect(() => { if (sessionId) save("bs-session", { id: sessionId }, sessionStorage); else drop("bs-session", sessionStorage); }, [sessionId]);

  const user = users.find((u) => u.id === sessionId && u.status === "active") ?? null;
  const record = (email: string, ok: boolean, reason?: string) =>
    setHistory((h) => [{ id: ++seq, at: stamp(), email, ok, reason }, ...h]);

  const login = useCallback(async (emailRaw: string, password: string): Promise<LoginResult> => {
    const email = emailRaw.trim().toLowerCase();
    const u = users.find((x) => x.email === email);
    if (!u) { record(email, false, "unknown"); return { ok: false, reason: "unknown" }; }
    if (u.status === "disabled") { record(email, false, "disabled"); return { ok: false, reason: "disabled" }; }
    if (u.status === "locked") { record(email, false, "locked"); return { ok: false, reason: "locked" }; }
    if ((await sha256(password)) !== u.hash) {
      const failed = u.failed + 1;
      const locked = failed >= getPolicy().maxFailed;
      setUsers((all) => all.map((x) => (x.id === u.id ? { ...x, failed, status: locked ? "locked" : x.status } : x)));
      record(email, false, locked ? "locked_now" : "bad_password");
      return locked ? { ok: false, reason: "locked" } : { ok: false, reason: "bad_password", left: getPolicy().maxFailed - failed };
    }
    const updated = { ...u, failed: 0, lastLogin: stamp() };
    setUsers((all) => all.map((x) => (x.id === u.id ? updated : x)));
    record(email, true);
    lastActive.current = Date.now();
    setExpired(false);
    setSessionId(u.id);
    return { ok: true, user: updated };
  }, [users]);

  const logout = useCallback((why: "user" | "idle" = "user") => {
    setSessionId(null);
    setExpired(why === "idle");
  }, []);

  // Automatic sign-out after IDLE_MINUTES without activity.
  useEffect(() => {
    if (!sessionId) return;
    const bump = () => { lastActive.current = Date.now(); };
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActive.current > getPolicy().idleMinutes * 60_000) logout("idle");
    }, 15_000);
    return () => { events.forEach((e) => window.removeEventListener(e, bump)); window.clearInterval(timer); };
  }, [sessionId, logout]);

  const requestReset = useCallback((emailRaw: string) => {
    const email = emailRaw.trim().toLowerCase();
    const u = users.find((x) => x.email === email);
    // Same answer whether the account exists or not: no account enumeration.
    setRequests((r) => [{ id: ++seq, email, userId: u?.id, at: stamp(), status: u ? "pending" : "unknown" }, ...r]);
  }, [users]);

  const changePassword = useCallback(async (current: string, next: string) => {
    if (!user) return false;
    if ((await sha256(current)) !== user.hash) return false;
    const hash = await sha256(next);
    setUsers((all) => all.map((x) => (x.id === user.id ? { ...x, hash, mustChange: false } : x)));
    return true;
  }, [user]);

  const resetPassword = useCallback(async (userId: string) => {
    const pw = tempPassword();
    const hash = await sha256(pw);
    setUsers((all) => all.map((x) => (x.id === userId ? { ...x, hash, mustChange: getPolicy().forceChangeOnReset, failed: 0, status: x.status === "disabled" ? "disabled" : "active" } : x)));
    setRequests((r) => r.map((q) => (q.userId === userId && q.status === "pending" ? { ...q, status: "done" } : q)));
    return pw;
  }, []);

  const setStatus = useCallback((userId: string, status: User["status"]) =>
    setUsers((all) => all.map((x) => (x.id === userId ? { ...x, status, failed: status === "active" ? 0 : x.failed } : x))), []);
  const setRole = useCallback((userId: string, role: Role) => setUsers((all) => all.map((x) => (x.id === userId ? { ...x, role } : x))), []);
  const addUser = useCallback(async (u: { name: string; email: string; role: Role; team: string }) => {
    const pw = tempPassword();
    const nu: User = { id: "U" + ++seq, ...u, email: u.email.trim().toLowerCase(), hash: await sha256(pw), status: "active", failed: 0, mustChange: true, createdAt: stamp() };
    setUsers((all) => [...all, nu]);
    return pw;
  }, []);
  const updateUser = useCallback((userId: string, patch: Partial<Pick<User, "name" | "email" | "team" | "role" | "phone">>) =>
    setUsers((all) => all.map((x) => (x.id === userId ? { ...x, ...patch, email: (patch.email ?? x.email).trim().toLowerCase() } : x))), []);
  const deleteUser = useCallback((userId: string) => setUsers((all) => all.filter((x) => x.id !== userId)), []);
  const updateProfile = useCallback((patch: Partial<Pick<User, "name" | "team" | "photo" | "phone">>) => {
    if (!user) return;
    setUsers((all) => all.map((x) => (x.id === user.id ? { ...x, ...patch } : x)));
  }, [user]);

  const can = useCallback((a: Action) => !!user && ACTIONS[a].includes(user.role), [user]);
  const sees = useCallback((p: Page) => !!user && PAGES[p].includes(user.role), [user]);

  const directory = useMemo(() => users.filter((u) => u.status === "active").map(({ id, name, role, photo }) => ({ id, name, role, photo })), [users]);
  const value = useMemo<AuthCtx>(() => ({
    mode: "demo", emails: [], smtp: null, directory, refresh: () => undefined,
    checkResetLink: async () => null, resetWithLink: async () => ({ ok: false, reason: "invalid_link" }),
    ready, user, users, requests, history, expired, login, logout, requestReset, changePassword,
    resetPassword, setStatus, setRole, addUser, updateProfile, updateUser, deleteUser, can, sees,
  }), [directory, ready, user, users, requests, history, expired, login, logout, requestReset, changePassword, resetPassword, setStatus, setRole, addUser, updateProfile, updateUser, deleteUser, can, sees]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* ------------------------------------------------------------------ API mode (FastAPI + PostgreSQL) */
interface ApiUser extends Omit<User, "lastLogin" | "phone" | "photo"> { lastLogin: string | null; phone: string | null; photo: string | null }
const fromApi = (u: ApiUser): User => ({ ...u, lastLogin: u.lastLogin ?? undefined, phone: u.phone ?? undefined, photo: u.photo ?? undefined });

function ApiAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [requests, setRequests] = useState<ResetRequest[]>([]);
  const [history, setHistory] = useState<LoginEvent[]>([]);
  const [emails, setEmails] = useState<OutboxItem[]>([]);
  const [smtp, setSmtp] = useState<AuthCtx["smtp"]>(null);
  const [directory, setDirectory] = useState<Colleague[]>([]);
  const [ready, setReady] = useState(false);
  const [expired, setExpired] = useState(false);
  const lastActive = useRef(Date.now());

  const usePolicy = (p?: Policy) => { if (p) serverPolicy = { ...DEFAULT_POLICY, ...p }; };

  const loadAdmin = useCallback(async () => {
    const [us, rq, hi, em] = await Promise.all([
      api<ApiUser[]>("GET", "/admin/utilisateurs"),
      api<ResetRequest[]>("GET", "/admin/demandes"),
      api<LoginEvent[]>("GET", "/admin/connexions"),
      api<{ smtp: AuthCtx["smtp"]; items: OutboxItem[] }>("GET", "/admin/courriels"),
    ]);
    setUsers(us.map(fromApi)); setRequests(rq); setHistory(hi); setEmails(em.items); setSmtp(em.smtp);
  }, []);
  const loadDirectory = useCallback(async () => { setDirectory(await api<Colleague[]>("GET", "/annuaire")); }, []);
  const refresh = useCallback(() => {
    if (!user) return;
    loadDirectory().catch(() => undefined);
    if (user.role === "admin") loadAdmin().catch(() => undefined);
  }, [user, loadAdmin, loadDirectory]);

  // Restore the session after a page reload.
  useEffect(() => {
    (async () => {
      if (hasToken()) {
        try { const r = await api<{ user: ApiUser; policy: Policy }>("GET", "/auth/moi"); usePolicy(r.policy); setUser(fromApi(r.user)); }
        catch { setToken(null); }
      } else {
        api<Policy>("GET", "/auth/politique").then(usePolicy).catch(() => undefined);
      }
      setReady(true);
    })();
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  // Admin screens stay fresh: new sign-ins, reset requests and emails appear by themselves.
  useEffect(() => {
    if (user?.role !== "admin") return;
    const id = window.setInterval(() => loadAdmin().catch(() => undefined), 15_000);
    return () => window.clearInterval(id);
  }, [user, loadAdmin]);

  const logout = useCallback((why: "user" | "idle" = "user") => {
    if (hasToken()) api("POST", "/auth/deconnexion").catch(() => undefined);
    setToken(null); setUser(null); setUsers([]); setExpired(why === "idle"); resetCollections();
  }, []);
  useEffect(() => {
    const onExpired = () => { setToken(null); setUser(null); setExpired(true); };
    window.addEventListener("bs-unauthorized", onExpired);
    return () => window.removeEventListener("bs-unauthorized", onExpired);
  }, []);
  useEffect(() => {
    if (!user) return;
    const bump = () => { lastActive.current = Date.now(); };
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActive.current > getPolicy().idleMinutes * 60_000) logout("idle");
    }, 15_000);
    return () => { events.forEach((e) => window.removeEventListener(e, bump)); window.clearInterval(timer); };
  }, [user, logout]);

  const login = useCallback(async (email: string, password: string): Promise<LoginResult> => {
    try {
      const r = await api<{ token: string; user: ApiUser; policy: Policy }>("POST", "/auth/connexion", { email, password });
      setToken(r.token); usePolicy(r.policy); resetCollections();
      const u = fromApi(r.user);
      lastActive.current = Date.now(); setExpired(false); setUser(u);
      return { ok: true, user: u };
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        const d = e.detail as { raison: LoginResult extends { reason: infer R } ? R : never; left?: number };
        return { ok: false, reason: d.raison ?? "unknown", left: d.left };
      }
      return { ok: false, reason: "offline" };
    }
  }, []);

  const requestReset = useCallback(async (email: string) => { await api("POST", "/auth/mot-de-passe-oublie", { email }); }, []);
  const checkResetLink = useCallback(async (token: string) => {
    try { const r = await api<{ email: string; name: string; type: "reinit" | "invitation"; policy: Policy }>("GET", `/auth/lien/${encodeURIComponent(token)}`); usePolicy(r.policy); return r; }
    catch { return null; }
  }, []);
  const resetWithLink = useCallback(async (token: string, password: string): Promise<ResetResult> => {
    try { const r = await api<{ email: string }>("POST", "/auth/reinitialiser", { token, password }); return { ok: true, email: r.email }; }
    catch (e) {
      if (e instanceof ApiError && e.status === 422) return { ok: false, reason: "weak", errors: (e.detail as { erreurs?: string[] }).erreurs };
      if (e instanceof ApiError && e.status === 400) return { ok: false, reason: "invalid_link" };
      return { ok: false, reason: "offline" };
    }
  }, []);
  const changePassword = useCallback(async (current: string, next: string) => {
    try { await api("POST", "/auth/mot-de-passe", { current, next }); setUser((u) => (u ? { ...u, mustChange: false } : u)); return true; }
    catch { return false; }
  }, []);
  const updateProfile = useCallback((patch: Partial<Pick<User, "name" | "team" | "photo" | "phone">>) => {
    const body = { ...patch, ...("photo" in patch ? { photo: patch.photo ?? "" } : {}) };
    setUser((u) => (u ? { ...u, ...patch } : u));
    api<ApiUser>("PATCH", "/auth/moi", body).then((u) => setUser(fromApi(u))).catch(() => undefined);
  }, []);

  // Admin actions: the API sends the emails (invitation, reset link, role change) and writes the audit log.
  const after = useCallback(<T,>(p: Promise<T>) => p.finally(() => { loadAdmin().catch(() => undefined); loadDirectory().catch(() => undefined); }), [loadAdmin, loadDirectory]);
  const resetPassword = useCallback(async (userId: string) => {
    const r = await after(api<{ emailSent: boolean; link: string | null }>("POST", `/admin/utilisateurs/${userId}/reinitialiser`));
    return r.link ?? "";
  }, [after]);
  const addUser = useCallback(async (u: { name: string; email: string; role: Role; team: string }) => {
    const r = await after(api<{ emailSent: boolean; tempPassword: string | null }>("POST", "/admin/utilisateurs", u));
    return r.tempPassword ?? "";
  }, [after]);
  const setStatus = useCallback((userId: string, status: User["status"]) => { after(api("PATCH", `/admin/utilisateurs/${userId}`, { status })).catch(() => undefined); }, [after]);
  const setRole = useCallback((userId: string, role: Role) => { after(api("PATCH", `/admin/utilisateurs/${userId}`, { role })).catch(() => undefined); }, [after]);
  const updateUser = useCallback((userId: string, patch: Partial<Pick<User, "name" | "email" | "team" | "role" | "phone">>) => { after(api("PATCH", `/admin/utilisateurs/${userId}`, patch)).catch(() => undefined); }, [after]);
  const deleteUser = useCallback((userId: string) => { after(api("DELETE", `/admin/utilisateurs/${userId}`)).catch(() => undefined); }, [after]);

  const can = useCallback((a: Action) => !!user && ACTIONS[a].includes(user.role), [user]);
  const sees = useCallback((p: Page) => !!user && PAGES[p].includes(user.role), [user]);

  const value = useMemo<AuthCtx>(() => ({
    mode: "api", ready, user, users, requests, history, expired, emails, smtp, directory, refresh, checkResetLink, resetWithLink,
    login, logout, requestReset, changePassword, resetPassword, setStatus, setRole, addUser, updateProfile, updateUser, deleteUser, can, sees,
  }), [ready, user, users, requests, history, expired, emails, smtp, directory, refresh, checkResetLink, resetWithLink, login, logout, requestReset, changePassword, resetPassword, setStatus, setRole, addUser, updateProfile, updateUser, deleteUser, can, sees]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
