// Demonstration data. Every screen fed by this file shows a "données de démonstration" banner.
// Replace by real results as soon as the experiments produce them (experiments/*.csv).
import casesFile from "./cases_demo.json";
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
  { name: "Gaussian Copula", family: "Statistique", fidelity: "OK", realism: 0.71, diversity: "OK", privacy: "OK", verdict: "REJETÉ", reason: "trop facile à distinguer (AUC 0,71)" },
  { name: "CTGAN", family: "GAN", fidelity: "OK", realism: 0.63, diversity: "12 % doublons", privacy: "OK", verdict: "REJETÉ", reason: "mode collapse" },
  { name: "TVAE", family: "VAE", fidelity: "OK", realism: 0.61, diversity: "OK", privacy: "OK", verdict: "ACCEPTÉ", reason: "" },
  { name: "TabDDPM", family: "Diffusion", fidelity: "OK", realism: 0.58, diversity: "OK", privacy: "OK", verdict: "ACCEPTÉ", reason: "" },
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
export const llmSummary: LlmSummaryRow[] = [
  { strategy: "prompt_only", compliance_pct: 10, critical_ok: "1/3", shown_rejected: 9, invented_factor_pct: 80, calls_per_case: 1.0, p95_s: 0.9 },
  { strategy: "mono_A", compliance_pct: 50, critical_ok: "1/3", shown_rejected: 5, invented_factor_pct: 40, calls_per_case: 1.0, p95_s: 0.9 },
  { strategy: "mono_B", compliance_pct: 90, critical_ok: "2/3", shown_rejected: 1, invented_factor_pct: 0, calls_per_case: 1.0, p95_s: 2.5 },
  { strategy: "cascade", compliance_pct: 100, critical_ok: "3/3", shown_rejected: 0, invented_factor_pct: 0, calls_per_case: 1.2, p95_s: 3.4 },
  { strategy: "cascade_no_rules", compliance_pct: 100, critical_ok: "3/3", shown_rejected: 0, invented_factor_pct: 0, calls_per_case: 1.5, p95_s: 3.4 },
];

export const latency = Array.from({ length: 30 }, (_, i) => ({
  day: i + 1,
  p95: Math.round(420 + 30 * Math.sin(i / 3) + (i >= 21 && i <= 23 ? [380, 520, 150][i - 21] : 0)),
}));

export const drift = [
  { feature: "income", psi: 0.03 }, { feature: "customer_age", psi: 0.05 }, { feature: "name_email_sim.", psi: 0.04 },
  { feature: "velocity_6h", psi: 0.22 }, { feature: "device_os", psi: 0.06 }, { feature: "credit_risk", psi: 0.08 },
];
