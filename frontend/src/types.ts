export type Effect = "augmente" | "diminue";

export interface ShapFactor {
  feature: string;
  value: number | string;
  shap: number;
}

export interface Alert {
  case_id: string;
  category: string;
  expected: "explain" | "abstain" | "escalate";
  critical?: boolean;
  score: number;
  features: Record<string, number | string>;
  shap_top5: ShapFactor[];
  question?: string | null;
  note?: string;
}

export interface Explanation {
  case_id: string;
  route: string; // rules | A | A>B
  final: "explain" | "abstain" | "escalate";
  explanation: string;
  cited_factors: { feature: string; value: number | string; effect: Effect }[];
  rejected_by_verifier: string[]; // reasons of a rejected first attempt, if any
  latency_ms: number;
  degraded?: boolean;
  simulated?: boolean; // the API replaced the cascade by its stub: placeholder text
}

export interface LlmSummaryRow {
  strategy: string;
  compliance_pct: number;
  critical_ok: string;
  shown_rejected: number;
  invented_factor_pct: number;
  calls_per_case: number;
  p95_s: number;
}

export interface ToolCall {
  tool: string;
  args: Record<string, unknown>;
  allowed: boolean;
  result?: string;
}

export interface ChatReply {
  text: string;
  tools: ToolCall[];
  refused: boolean;
}
