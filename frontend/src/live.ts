// Live supervision data for the console, read from the API (GET /health and GET /metrics, M3).
// In demo mode there is no server: the hooks return null and the pages show their example data.
import { useCallback, useEffect, useState } from "react";
import { DEMO, getAlerts } from "./api";
import { api } from "./backend";
import { alerts as demoAlerts } from "./demo/data";
import type { Alert } from "./types";

interface ServiceState { etat: "ok" | "panne"; panne_simulee?: boolean; version?: string | null; simule?: boolean; modeles_manquants?: string[] }
export interface Health { mode_degrade: boolean; raisons: string[]; services: { detecteur: ServiceState; llm: ServiceState; base: ServiceState } }
export interface RouteLatency { n: number; p50_ms: number; p95_ms: number; erreurs_5xx: number }
export interface Metrics {
  latences: Record<string, RouteLatency>;
  detection: { demandes: number; taux_alertes: number | null; scores_en_mode_degrade: number; ecritures_perdues: number };
  llm: { explications: number; appels_par_alerte: number | null; taux_rejet_a: number | null; routes: Record<string, number>; statuts: Record<string, number> } | null;
  derive: { n: number; statut: string; variables: Record<string, { psi: number; ks?: number | null }> };
  seuils: Record<string, number>;
}
export interface Supervision { health: Health | null; metrics: Metrics | null; reachable: boolean; refresh: () => void }

/** Polls the API every 10 s. `null` in demo mode. */
export function useSupervision(withMetrics = true): Supervision | null {
  const [health, setHealth] = useState<Health | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [reachable, setReachable] = useState(true);
  const refresh = useCallback(() => {
    if (DEMO) return;
    fetch("/api/health").then((r) => (r.ok ? r.json() : Promise.reject())).then((h: Health) => { setHealth(h); setReachable(true); }).catch(() => setReachable(false));
    if (withMetrics) fetch("/api/metrics").then((r) => (r.ok ? r.json() : Promise.reject())).then((m: Metrics) => setMetrics(m)).catch(() => undefined);
  }, [withMetrics]);
  useEffect(() => {
    if (DEMO) return;
    refresh();
    const id = window.setInterval(refresh, 10_000);
    return () => window.clearInterval(id);
  }, [refresh]);
  return DEMO ? null : { health, metrics, reachable, refresh };
}

/** Real outage drill: opens or closes the circuit breaker of the API (POST /ops/panne). */
export const simulateOutage = (k: "detector" | "llm", active: boolean) =>
  api("POST", "/ops/panne", { composant: k === "detector" ? "detecteur" : "llm", active });

/** Alerts stored by the API, or the example set in demo mode. */
export function useAlerts(): Alert[] {
  const [rows, setRows] = useState<Alert[]>(DEMO ? demoAlerts : []);
  useEffect(() => { if (!DEMO) getAlerts().then(setRows).catch(() => undefined); }, []);
  return rows;
}
