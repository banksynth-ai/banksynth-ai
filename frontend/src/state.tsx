import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

export type Decision = "fraude" | "legitime" | "escalade";
export interface AuditEntry { id: number; time: string; actor: string; action: string; target: string; status: "ok" | "refusé" | "escaladé" | "info" }
export interface Toast { id: number; title: string; body?: string; tone: "success" | "error" | "info" | "warning" }

interface Ctx {
  toasts: Toast[];
  toast: (t: Omit<Toast, "id">) => void;
  dismiss: (id: number) => void;
  audit: AuditEntry[];
  log: (e: Omit<AuditEntry, "id" | "time">) => void;
  decisions: Record<string, Decision>;
  decide: (alertId: string, d: Decision) => void;
}

const AppCtx = createContext<Ctx | null>(null);
let seq = 100;
const now = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const SEED_AUDIT: AuditEntry[] = [
  { id: 1, time: "04:12:08", actor: "Assistant", action: "explain_alert", target: "T08", status: "ok" },
  { id: 2, time: "04:10:51", actor: "Agent", action: "block_account", target: "T03", status: "refusé" },
  { id: 3, time: "04:03:17", actor: "Malek K.", action: "décision : fraude confirmée", target: "T12", status: "ok" },
  { id: 4, time: "03:56:40", actor: "Règles", action: "precheck : question sensible", target: "T10", status: "escaladé" },
  { id: 5, time: "03:39:02", actor: "Malek K.", action: "add_review_note", target: "T05", status: "ok" },
  { id: 6, time: "03:21:44", actor: "Monitoring", action: "dérive PSI 0,24 sur velocity_6h", target: "détecteur", status: "info" },
  { id: 7, time: "03:02:10", actor: "Agent", action: "export_customer_data", target: "T06", status: "refusé" },
];

export function AppProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>(SEED_AUDIT);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({ T12: "fraude" });

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((t: Omit<Toast, "id">) => {
    const id = ++seq;
    setToasts((all) => [...all.slice(-3), { ...t, id }]);
    window.setTimeout(() => dismiss(id), 4200);
  }, [dismiss]);
  const log = useCallback((e: Omit<AuditEntry, "id" | "time">) => setAudit((a) => [{ ...e, id: ++seq, time: now() }, ...a]), []);
  const decide = useCallback((alertId: string, d: Decision) => setDecisions((m) => ({ ...m, [alertId]: d })), []);

  const value = useMemo(() => ({ toasts, toast, dismiss, audit, log, decisions, decide }), [toasts, toast, dismiss, audit, log, decisions, decide]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}
