// One home page per role: each job starts its day with what it needs, and only that.
import type { ReactNode } from "react";
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Activity, ArrowRight, Ban, CheckCircle2, ClipboardList, Cpu, Database, Download, FileWarning, Gauge, History, KeyRound, Lock,
  Megaphone, MessageSquareWarning, ScrollText, Server, ShieldAlert, ShieldCheck, UserPlus, Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ROLES, useAuth } from "../auth";
import { Avatar, Badge, C, Card, CountUp, downloadCsv, Empty, FeaturedIcon, Page, PageHead } from "../components/ui";
import { useAlerts, useSupervision } from "../live";
import { useApp } from "../state";
import { fmtDate, SEED_ANNOUNCEMENTS, SEED_COMPLAINTS, SEED_ESCALATIONS, SEED_NOTES, useCollection } from "../store";
import type { Announcement, Complaint, Escalation, Note } from "../store";
import { LEVEL } from "./Announcements";
import Dashboard from "./Dashboard";

function Kpi({ icon, tone, label, value, hint, onClick }: { icon: LucideIcon; tone: "brand" | "success" | "error" | "warning" | "gray"; label: string; value: number; hint?: string; onClick?: () => void }) {
  return (
    <Card>
      <button className="kpi" onClick={onClick} disabled={!onClick}>
        <div className="row" style={{ gap: 12 }}><FeaturedIcon icon={icon} tone={tone} /><span className="muted t-sm">{label}</span></div>
        <div className="metric-value"><CountUp value={value} /></div>
        {hint && <span className="t-xs muted">{hint}</span>}
      </button>
    </Card>
  );
}

function Pinned() {
  const { lang } = useApp();
  const { items } = useCollection<Announcement>("bs-announcements", SEED_ANNOUNCEMENTS);
  return <>{items.filter((a) => a.pinned).map((a) => (
    <div key={a.id} className={`ann-banner ${a.level}`} role="status">
      <span className={`badge ${LEVEL[a.level].tone}`}><i className="dot" />{LEVEL[a.level][lang]}</span>
      <div><b>{a.title}</b><span className="muted"> · {a.body}</span></div>
    </div>
  ))}</>;
}

function List({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <Card title={title} actions={action}><div className="home-list">{children}</div></Card>;
}

/* ------------------------------------------------------------------ analyst */
function AnalystHome() {
  const { t, me, decisions } = useApp();
  const alerts = useAlerts();
  const go = useNavigate();
  const esc = useCollection<Escalation>("bs-escalations", SEED_ESCALATIONS).items.filter((e) => e.from === me.name);
  const notes = useCollection<Note>("bs-notes", SEED_NOTES).items.filter((n) => n.author === me.name);
  const todo = alerts.filter((a) => !decisions[a.case_id]).sort((a, b) => b.score - a.score);
  const done = Object.keys(decisions).length;
  return (
    <>
      <div className="grid g-4 mb">
        <Kpi icon={FileWarning} tone="warning" label={t("Alertes à traiter", "Alerts to review")} value={todo.length} onClick={() => go("/alertes")} />
        <Kpi icon={ShieldAlert} tone="error" label={t("Dont critiques", "Of which critical")} value={todo.filter((a) => a.critical).length} />
        <Kpi icon={CheckCircle2} tone="success" label={t("Décisions prises", "Decisions made")} value={done} />
        <Kpi icon={ClipboardList} tone="brand" label={t("Mes escalades ouvertes", "My open escalations")} value={esc.filter((e) => e.status === "ouverte").length} onClick={() => go("/escalades")} />
      </div>
      <div className="grid g-2">
        <List title={t("Priorités du moment", "Top priorities")} action={<button className="btn sm primary" onClick={() => go("/alertes")}>{t("Ouvrir la file", "Open the queue")}<ArrowRight size={16} /></button>}>
          {todo.slice(0, 6).map((a) => (
            <button key={a.case_id} className="home-row" onClick={() => go(`/alertes?id=${a.case_id}`)}>
              <b className="mono">{a.case_id}</b><span className="muted t-sm" style={{ flex: 1 }}>{a.shap_top5[0]?.feature ?? t("aucun contexte SHAP", "no SHAP context")}</span>
              {a.critical && <Badge tone="error" dot>{t("Critique", "Critical")}</Badge>}<b className="num">{a.score.toFixed(2)}</b>
            </button>
          ))}
        </List>
        <List title={t("Suivi de mes escalades", "My escalations")}>
          {esc.length === 0 ? <Empty icon={ShieldAlert} title={t("Aucune escalade", "No escalation")} text={t("Les cas envoyés au superviseur apparaîtront ici.", "Cases sent to the supervisor will show here.")} /> :
            esc.slice(0, 5).map((e) => (
              <div key={e.id} className="home-row static"><b className="mono">{e.alertId}</b><span className="muted t-sm" style={{ flex: 1 }}>{fmtDate(e.createdAt)}</span>
                <Badge tone={e.status === "ouverte" ? "warning" : e.status === "bloque" ? "error" : "success"} dot>{e.status === "ouverte" ? t("En attente", "Waiting") : e.status === "bloque" ? t("Bloqué", "Blocked") : t("Levé", "Released")}</Badge></div>
            ))}
          {notes.length > 0 && <p className="t-xs muted" style={{ padding: "12px 24px" }}>{t(`${notes.length} note(s) rédigée(s) sur vos dossiers.`, `${notes.length} note(s) written on your cases.`)}</p>}
        </List>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ auditor */
function AuditorHome() {
  const { t, audit, toast } = useApp();
  const go = useNavigate();
  const complaints = useCollection<Complaint>("bs-complaints", SEED_COMPLAINTS).items;
  const esc = useCollection<Escalation>("bs-escalations", SEED_ESCALATIONS).items;
  const refused = audit.filter((e) => e.status === "refusé");
  const byActor = useMemo(() => {
    const m = new Map<string, number>();
    audit.forEach((e) => { if (e.action.startsWith("décision") || e.action.startsWith("decision")) m.set(e.actor, (m.get(e.actor) ?? 0) + 1); });
    return [...m.entries()].map(([name, n]) => ({ name, n }));
  }, [audit]);
  const exportPack = () => {
    downloadCsv("rapport_conformite.csv", [
      ...audit.map((e) => ({ type: "journal", date: e.time, acteur: e.actor, action: e.action, cible: e.target, statut: e.status })),
      ...complaints.map((c) => ({ type: "reclamation", date: c.createdAt, acteur: c.owner, action: c.status, cible: c.alertId, statut: c.resolution ?? "" })),
      ...esc.map((e) => ({ type: "escalade", date: e.createdAt, acteur: e.decidedBy ?? e.from, action: e.status, cible: e.alertId, statut: e.comment ?? "" })),
    ]);
    toast({ tone: "success", title: t("Rapport de conformité exporté", "Compliance report exported") });
  };
  return (
    <>
      <div className="grid g-4 mb">
        <Kpi icon={Ban} tone="error" label={t("Actions refusées par l'IA", "Actions refused by the AI")} value={refused.length} onClick={() => go("/audit")} hint={t("bloquer, approuver, exporter", "block, approve, export")} />
        <Kpi icon={ShieldCheck} tone="success" label={t("Réponses fausses montrées", "Wrong answers shown")} value={0} hint={t("mesuré sur 90 réponses (J2)", "measured on 90 answers (J2)")} />
        <Kpi icon={ShieldAlert} tone="warning" label={t("Blocages validés", "Blocks signed off")} value={esc.filter((e) => e.status === "bloque").length} onClick={() => go("/escalades")} />
        <Kpi icon={MessageSquareWarning} tone="brand" label={t("Réclamations ouvertes", "Open complaints")} value={complaints.filter((c) => c.status === "nouvelle" || c.status === "en_cours").length} onClick={() => go("/reclamations")} />
      </div>
      <div className="grid g-2">
        <Card title={t("Décisions humaines par personne", "Human decisions by person")} description={t("Contrôle de la répartition du travail et des décisions.", "Checks how work and decisions are spread.")}
          actions={<button className="btn sm" onClick={exportPack}><Download size={16} />{t("Rapport de conformité", "Compliance report")}</button>}>
          <div className="card-body">
            {byActor.length === 0 ? <p className="muted t-sm">{t("Aucune décision enregistrée pour l'instant.", "No decision recorded yet.")}</p> : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={byActor} margin={{ left: -16 }}>
                  <CartesianGrid vertical={false} stroke={C.grid} /><XAxis dataKey="name" tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} /><Tooltip contentStyle={{ borderRadius: 8 }} />
                  <Bar dataKey="n" radius={[6, 6, 0, 0]} barSize={36}>{byActor.map((d) => <Cell key={d.name} fill={C.brand} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
        <List title={t("Derniers refus et escalades", "Latest refusals and escalations")} action={<button className="btn sm" onClick={() => go("/audit")}>{t("Journal complet", "Full log")}</button>}>
          {audit.filter((e) => e.status !== "info" && e.status !== "ok").slice(0, 6).map((e) => (
            <div key={e.id} className="home-row static"><span className="num muted t-sm">{e.time}</span><b>{e.actor}</b><span className="muted t-sm" style={{ flex: 1 }}>{e.action}</span><Badge tone={e.status === "refusé" ? "error" : "warning"} dot>{e.target}</Badge></div>
          ))}
        </List>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ admin (IT / identity and access) */
function AdminHome({ outage }: { outage: { detector: boolean; llm: boolean } }) {
  const { t, lang } = useApp();
  const { users, requests, history } = useAuth();
  const live = useSupervision(false);
  const go = useNavigate();
  const day = history.filter((h) => Date.now() - new Date(h.at).getTime() < 86_400_000);
  const services: { name: string; icon: LucideIcon; down: boolean }[] = [
    { name: t("Détecteur", "Detector"), icon: Gauge, down: outage.detector }, { name: t("Assistant LLM", "LLM assistant"), icon: Cpu, down: outage.llm },
    { name: "API", icon: Server, down: !!live && !live.reachable }, { name: t("Base de données", "Database"), icon: Database, down: live?.health?.services.base.etat === "panne" },
  ];
  const byRole = (Object.keys(ROLES) as (keyof typeof ROLES)[]).map((r) => ({ name: ROLES[r][lang], n: users.filter((u) => u.role === r).length }));
  return (
    <>
      <div className="grid g-4 mb">
        <Kpi icon={Users} tone="brand" label={t("Comptes actifs", "Active accounts")} value={users.filter((u) => u.status === "active").length} onClick={() => go("/admin")} />
        <Kpi icon={Lock} tone="error" label={t("Comptes verrouillés", "Locked accounts")} value={users.filter((u) => u.status === "locked").length} onClick={() => go("/admin")} />
        <Kpi icon={KeyRound} tone="warning" label={t("Demandes de mot de passe", "Password requests")} value={requests.filter((r) => r.status === "pending").length} onClick={() => go("/admin?tab=demandes")} />
        <Kpi icon={History} tone="success" label={t("Connexions sur 24 h", "Sign-ins in 24 h")} value={day.filter((h) => h.ok).length} hint={t(`${day.filter((h) => !h.ok).length} échec(s)`, `${day.filter((h) => !h.ok).length} failure(s)`)} onClick={() => go("/admin?tab=connexions")} />
      </div>
      <div className="grid g-3 mb">
        <Card title={t("État des services", "Service status")} actions={<button className="btn sm" onClick={() => go("/systeme")}>{t("Supervision", "Monitoring")}</button>}>
          <div className="home-list">{services.map((s) => (
            <div key={s.name} className="home-row static"><FeaturedIcon icon={s.icon} tone={s.down ? "error" : "success"} /><b style={{ flex: 1 }}>{s.name}</b><Badge tone={s.down ? "error" : "success"} dot>{s.down ? t("Indisponible", "Down") : t("Opérationnel", "Operational")}</Badge></div>
          ))}</div>
        </Card>
        <Card title={t("Comptes par rôle", "Accounts by role")}>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={byRole} margin={{ left: -24 }}><XAxis dataKey="name" tickLine={false} axisLine={false} stroke={C.axis} fontSize={11} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} stroke={C.axis} fontSize={12} /><Tooltip contentStyle={{ borderRadius: 8 }} />
                <Bar dataKey="n" radius={[6, 6, 0, 0]} barSize={32} fill={C.brand} /></BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t("Actions rapides", "Quick actions")}>
          <div className="home-list">
            {[[UserPlus, t("Créer un compte", "Create an account"), "/admin"], [KeyRound, t("Traiter les demandes", "Handle requests"), "/admin?tab=demandes"], [ShieldCheck, t("Politique de sécurité", "Security policy"), "/admin?tab=securite"], [Megaphone, t("Publier une annonce", "Publish an announcement"), "/annonces"], [Activity, t("Tester une panne", "Run an outage drill"), "/systeme"]].map(([I, l, to]) => {
              const Icon = I as LucideIcon;
              return <button key={l as string} className="home-row" onClick={() => go(to as string)}><Icon size={18} /><span style={{ flex: 1 }}>{l as string}</span><ArrowRight size={16} /></button>;
            })}
          </div>
        </Card>
      </div>
      <List title={t("Dernières connexions", "Latest sign-ins")} action={<button className="btn sm" onClick={() => go("/admin?tab=connexions")}>{t("Historique", "History")}</button>}>
        {history.length === 0 ? <p className="muted t-sm" style={{ padding: "0 24px 20px" }}>{t("Aucune connexion enregistrée.", "No sign-in recorded.")}</p> :
          history.slice(0, 6).map((h) => {
            const u = users.find((x) => x.email === h.email);
            return <div key={h.id} className="home-row static"><Avatar name={u?.name ?? h.email} size="sm" tone="brand" src={u?.photo} /><span style={{ flex: 1 }}>{u?.name ?? h.email}</span><span className="muted t-sm">{fmtDate(h.at)}</span><Badge tone={h.ok ? "success" : "error"} dot>{h.ok ? t("Réussie", "Success") : t("Échec", "Failed")}</Badge></div>;
          })}
      </List>
      <p className="t-xs muted" style={{ marginTop: 16 }}><ScrollText size={12} style={{ verticalAlign: -2 }} /> {t("L'administrateur gère les accès et la plateforme. Il ne voit ni les alertes ni les données des clients (séparation des tâches).", "The administrator runs access and the platform. They see neither alerts nor customer data (segregation of duties).")}</p>
    </>
  );
}

export default function RoleHome({ outage }: { outage: { detector: boolean; llm: boolean } }) {
  const { t, me } = useApp();
  const { user } = useAuth();
  if (!user || user.role === "supervisor") return <Dashboard />;
  const first = me.name.split(" ")[0];
  const sub = { analyst: t("Votre file d'alertes et vos dossiers en cours.", "Your alert queue and open cases."), auditor: t("Contrôle des décisions, des refus de l'IA et des réclamations.", "Review of decisions, AI refusals and complaints."), admin: t("Comptes, accès et santé de la plateforme.", "Accounts, access and platform health.") }[user.role];
  return (
    <Page>
      <PageHead title={t(`Bonjour ${first}`, `Hello ${first}`)} description={`${sub} · ${t(ROLES[user.role].fr, ROLES[user.role].en)}`} />
      <Pinned />
      {user.role === "analyst" && <AnalystHome />}
      {user.role === "auditor" && <AuditorHome />}
      {user.role === "admin" && <AdminHome outage={outage} />}
    </Page>
  );
}
