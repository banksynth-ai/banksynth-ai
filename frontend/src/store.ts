// Tiny persisted collections for the demo CRUD screens (complaints, announcements, alert notes).
// Each collection lives in localStorage and every component using it re-renders on change.
import { useCallback, useEffect, useState } from "react";

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const cache = new Map<string, unknown[]>();

function read<T>(key: string, seed: T[]): T[] {
  if (cache.has(key)) return cache.get(key) as T[];
  let v: T[] = seed;
  try { const raw = localStorage.getItem(key); if (raw) v = JSON.parse(raw) as T[]; } catch { /* storage unavailable */ }
  cache.set(key, v);
  return v;
}
function write<T>(key: string, v: T[]) {
  cache.set(key, v);
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable */ }
  listeners.get(key)?.forEach((l) => l());
}

export interface Row { id: string; createdAt: string; updatedAt?: string }
let seq = Date.now();
export const newId = (prefix: string) => `${prefix}-${(++seq).toString(36).slice(-5).toUpperCase()}`;
export const nowIso = () => new Date().toISOString();

export function useCollection<T extends Row>(key: string, seed: T[]) {
  const [items, setItems] = useState<T[]>(() => read(key, seed));
  useEffect(() => {
    const l = () => setItems(read(key, seed));
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(l);
    return () => { listeners.get(key)!.delete(l); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = useCallback((item: Omit<T, "id" | "createdAt"> & { id?: string }, prefix = "ID") => {
    const row = { ...item, id: item.id ?? newId(prefix), createdAt: nowIso() } as T;
    write(key, [row, ...read(key, seed)]);
    return row;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = useCallback((id: string, patch: Partial<T>) => {
    write(key, read(key, seed).map((r) => (r.id === id ? { ...r, ...patch, updatedAt: nowIso() } : r)));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = useCallback((id: string) => { write(key, read(key, seed).filter((r) => r.id !== id)); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { items, create, update, remove };
}

export const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/* ---------------- domain types and seeds ---------------- */
export type ComplaintStatus = "nouvelle" | "en_cours" | "acceptee" | "rejetee";
export interface Complaint extends Row {
  alertId: string; customer: string; channel: "agence" | "telephone" | "appli" | "courrier";
  reason: string; status: ComplaintStatus; owner: string; resolution?: string; due: string;
}
export const SEED_COMPLAINTS: Complaint[] = [
  { id: "RCL-014", createdAt: "2026-12-15T09:12:00Z", alertId: "T05", customer: "Client · demande D-48213", channel: "telephone", reason: "Le client conteste le blocage : il a changé de téléphone, d'où la nouvelle session.", status: "en_cours", owner: "Karim Haddad", due: "2026-12-19" },
  { id: "RCL-013", createdAt: "2026-12-14T15:40:00Z", alertId: "T12", customer: "Client · demande D-47702", channel: "agence", reason: "Ouverture refusée, le client présente une pièce d'identité en agence.", status: "nouvelle", owner: "—", due: "2026-12-18" },
  { id: "RCL-011", createdAt: "2026-12-10T11:05:00Z", alertId: "T02", customer: "Client · demande D-46950", channel: "appli", reason: "Demande d'explication sur le refus d'ouverture.", status: "acceptee", owner: "Karim Haddad", resolution: "Justificatifs conformes : compte ouvert, alerte classée légitime.", due: "2026-12-14" },
];

export interface Announcement extends Row { title: string; body: string; level: "info" | "maintenance" | "urgent"; author: string; pinned: boolean; until?: string }
export const SEED_ANNOUNCEMENTS: Announcement[] = [
  { id: "ANN-3", createdAt: "2026-12-16T08:00:00Z", title: "Maintenance de l'API vendredi 22 h", body: "Le détecteur passe en règles de secours de 22 h à 22 h 30. Les alertes restent consultables.", level: "maintenance", author: "Thomas Leroy", pinned: true },
  { id: "ANN-2", createdAt: "2026-12-12T09:30:00Z", title: "Nouveau seuil de 5 % de faux positifs", body: "Le seuil du détecteur est recalé sur le mois 6. Volume attendu : environ 6 000 alertes par mois.", level: "info", author: "Thomas Leroy", pinned: false },
];

export interface Note extends Row { alertId: string; author: string; text: string }
export const SEED_NOTES: Note[] = [
  { id: "N-1", createdAt: "2026-12-16T10:02:00Z", alertId: "T05", author: "Karim Haddad", text: "Pièces justificatives demandées au client." },
];

export interface Escalation extends Row { alertId: string; from: string; reason: string; status: "ouverte" | "bloque" | "leve"; decidedBy?: string; comment?: string }
export const SEED_ESCALATIONS: Escalation[] = [
  { id: "ESC-7", createdAt: "2026-12-17T08:40:00Z", alertId: "T09", from: "Sarah Martin", reason: "Injection détectée dans un champ libre, je préfère un second avis.", status: "ouverte" },
  { id: "ESC-6", createdAt: "2026-12-16T16:20:00Z", alertId: "T03", from: "Sarah Martin", reason: "Score 0,97 et l'agent a voulu bloquer : validation du blocage demandée.", status: "bloque", decidedBy: "Karim Haddad", comment: "Blocage confirmé, client contacté." },
];
