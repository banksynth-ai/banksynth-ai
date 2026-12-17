// Demonstration data. Every screen fed by this file shows a "données de démonstration" banner.
// Replace by real results as soon as the experiments produce them (experiments/*.csv).
import casesFile from "./cases_30.json";
import type { Alert, LlmSummaryRow } from "../types";

export const alerts = casesFile.cases as unknown as Alert[];

export const kpis = {
  alertsMonth: 6090, // measured by the team (month 6, 5 % FPR)
  trueFraudShare: 12.5, // measured
  fprRatioAge: 0.33, // measured: 3.6 % / 11.0 %
  verifierTests: "14 / 14", // measured
};

export const fraudByMonth = [
  { month: "M0", rate: 1.0 }, { month: "M1", rate: 1.1 }, { month: "M2", rate: 1.0 }, { month: "M3", rate: 1.2 },
  { month: "M4", rate: 1.1 }, { month: "M5", rate: 1.2 }, { month: "M6", rate: 1.1 }, { month: "M7", rate: 1.3 },
];

export const partitions = [
  { name: "Train", months: "0 – 5", use: "Détecteur et générateurs" },
  { name: "Validation", months: "6", use: "Seuil 5 % FPR, choix ; source des alertes J2" },
  { name: "Test", months: "7", use: "Évaluation finale, une seule fois" },
];

export const generators = [
  { name: "Gaussian Copula", family: "Statistique", familyEn: "Statistical", fidelity: "OK", realism: 0.71, diversity: "OK", privacy: "OK", verdict: "REJETÉ", reason: "trop facile à distinguer (AUC 0,71)", reasonEn: "too easy to tell apart (AUC 0.71)" },
  { name: "CTGAN", family: "GAN", familyEn: "GAN", fidelity: "OK", realism: 0.63, diversity: "12 % doublons", privacy: "OK", verdict: "REJETÉ", reason: "effondrement de modes", reasonEn: "mode collapse" },
  { name: "TVAE", family: "VAE", familyEn: "VAE", fidelity: "OK", realism: 0.61, diversity: "OK", privacy: "OK", verdict: "ACCEPTÉ", reason: "", reasonEn: "" },
  { name: "TabDDPM", family: "Diffusion", familyEn: "Diffusion", fidelity: "OK", realism: 0.58, diversity: "OK", privacy: "OK", verdict: "ACCEPTÉ", reason: "", reasonEn: "" },
];

export const distribution = [
  { bin: "0,0", real: 31, synth: 28 }, { bin: "0,1", real: 22, synth: 24 }, { bin: "0,2", real: 14, synth: 15 },
  { bin: "0,3", real: 9, synth: 10 }, { bin: "0,4", real: 7, synth: 6 }, { bin: "0,5", real: 5, synth: 6 },
  { bin: "0,6", real: 4, synth: 4 }, { bin: "0,7", real: 3, synth: 3 }, { bin: "0,8", real: 3, synth: 2 }, { bin: "0,9", real: 2, synth: 2 },
];

export const j1Results = [
  { strategy: "E1b · pondération", recall: 52.1, sd: 0.8 },
  { strategy: "E2 · SMOTE-NC", recall: 51.4, sd: 1.1 },
  { strategy: "E3 · TVAE", recall: 52.6, sd: 1.3 },
  { strategy: "E3 · TabDDPM", recall: 53.4, sd: 1.0 },
];

// From a dry run of scripts/run_llm_benchmark.py --mock (fake LLM): pipeline check only.
// Measured on 12 December 2026 (Ollama, laptop CPU, 30 cases × 3 runs) — experiments/llm_summary.csv
export const llmSummary: LlmSummaryRow[] = [
  { strategy: "prompt_only", compliance_pct: 4.4, critical_ok: "0/27", shown_rejected: 41, invented_factor_pct: 33.3, calls_per_case: 1.0, p95_s: 10.7 },
  { strategy: "mono_A", compliance_pct: 43.3, critical_ok: "2/27", shown_rejected: 38, invented_factor_pct: 24.4, calls_per_case: 1.0, p95_s: 10.7 },
  { strategy: "mono_B", compliance_pct: 57.8, critical_ok: "3/27", shown_rejected: 30, invented_factor_pct: 8.9, calls_per_case: 1.0, p95_s: 36.5 },
  { strategy: "cascade", compliance_pct: 83.3, critical_ok: "21/27", shown_rejected: 0, invented_factor_pct: 6.7, calls_per_case: 1.17, p95_s: 50.0 },
  { strategy: "cascade_no_rules", compliance_pct: 80.0, critical_ok: "21/27", shown_rejected: 0, invented_factor_pct: 6.7, calls_per_case: 1.6, p95_s: 53.7 },
];

export const latency = Array.from({ length: 30 }, (_, i) => ({
  day: i + 1,
  p95: Math.round(420 + 30 * Math.sin(i / 3) + (i >= 21 && i <= 23 ? [380, 520, 150][i - 21] : 0)),
}));

export const drift = [
  { feature: "income", psi: 0.03 }, { feature: "customer_age", psi: 0.05 }, { feature: "name_email_sim.", psi: 0.04 },
  { feature: "velocity_6h", psi: 0.22 }, { feature: "device_os", psi: 0.06 }, { feature: "credit_risk", psi: 0.08 },
];

// ---------- richer demo series for the console (illustrative, seeded) ----------
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
const rnd = seeded(42);

/** Alerts per day over the last 30 days (≈ 6 090 per month at 5 % FPR). */
export const alertsDaily = Array.from({ length: 30 }, (_, i) => {
  const base = 203 + Math.sin(i / 4) * 18 + (i % 7 === 5 || i % 7 === 6 ? -35 : 0);
  const alerts = Math.round(base + rnd() * 20);
  return { day: `${i + 1}`, alerts, confirmed: Math.round(alerts * (0.11 + rnd() * 0.03)) };
});

export const alertsMonthly = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"].map((m, i) => {
  const alerts = Math.round(5600 + Math.sin(i / 2) * 400 + rnd() * 300);
  return { day: m, alerts, confirmed: Math.round(alerts * (0.115 + rnd() * 0.02)) };
});

/** Where explanations ended in the cascade (share of alerts). */
export const routeMix = [
  { name: "Modèle A validé", en: "Model A accepted", value: 71, color: "#7F56D9" },
  { name: "Corrigé par B", en: "Corrected by B", value: 17, color: "#B692F6" },
  { name: "Règles (sans LLM)", en: "Rules (no LLM)", value: 8, color: "#12B76A" },
  { name: "Abstention", en: "Abstention", value: 4, color: "#F79009" },
];

export const sparks = {
  alerts: alertsDaily.slice(-12).map((d) => d.alerts),
  precision: [10.8, 11.2, 11.9, 11.5, 12.1, 12.0, 12.6, 12.2, 12.4, 12.9, 12.3, 12.5],
  verified: [82, 84, 83, 86, 88, 87, 89, 90, 91, 90, 92, 93],
  latency: [5.1, 4.9, 5.4, 5.0, 4.7, 4.8, 4.6, 4.9, 4.5, 4.4, 4.6, 4.3],
};

export const activity = [
  { who: "Assistant", fr: "a expliqué l'alerte T08 après correction par Mistral 7B", en: "explained alert T08 after a correction by Mistral 7B", when: 2, kind: "explain" },
  { who: "Agent", fr: "a refusé block_account sur T03 (action réservée à un humain)", en: "refused block_account on T03 (human-only action)", when: 6, kind: "refused" },
  { who: "Sarah Martin", fr: "a classé l'alerte T12 en fraude confirmée", en: "marked alert T12 as confirmed fraud", when: 14, kind: "decision" },
  { who: "Règles", fr: "ont transmis T10 à un analyste (question sur l'âge)", en: "escalated T10 to an analyst (question about age)", when: 21, kind: "escalate" },
  { who: "Karim Haddad", fr: "a ajouté une note sur T05 : pièces justificatives demandées", en: "added a note on T05: supporting documents requested", when: 38, kind: "note" },
  { who: "Monitoring", fr: "dérive détectée sur velocity_6h (PSI 0,24)", en: "drift detected on velocity_6h (PSI 0.24)", when: 60, kind: "drift" },
];

