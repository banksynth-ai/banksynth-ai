import type { ReactNode } from "react";
import { Check, CircleSlash, ShieldAlert, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, subtitle, demo = true }: { title: string; subtitle?: string; demo?: boolean }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {demo && null}
    </header>
  );
}

export function Card({ title, children, className = "", aside }: { title?: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={`card ${className}`}>
      {(title || aside) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

type Icon = LucideIcon;

export function Kpi({ value, label, status, tone = "ink", icon: I }: { value: string; label: string; status?: string; tone?: "ink" | "teal" | "orange" | "gold"; icon?: Icon }) {
  return (
    <div className={`kpi tone-${tone}`}>
      {I && <div className="kpi-top"><I size={15} strokeWidth={1.8} /></div>}
      <div className="kpi-value">{value}</div>
      <div className="kpi-label">{label}</div>
      {status && <div className="kpi-status">{status}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "ok" | "ko" | "warn" | "neutral" | "info" }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Meter({ value }: { value: number }) {
  return <div className="meter" aria-hidden="true"><i style={{ width: `${Math.round(value * 100)}%` }} /></div>;
}

/** The path an explanation took through the cascade. */
export type StepState = "pass" | "fail" | "stop" | "skip" | "idle";
export function Trace({ steps }: { steps: { label: string; detail: string; state: StepState }[] }) {
  const icon = (s: StepState) =>
    s === "pass" ? <Check size={13} strokeWidth={2.5} /> : s === "fail" ? <X size={13} strokeWidth={2.5} />
      : s === "stop" ? <ShieldAlert size={13} /> : s === "skip" ? <CircleSlash size={12} /> : null;
  return (
    <ol className="trace" aria-label="Parcours de l'explication dans la cascade" style={{ listStyle: "none", padding: 0 }}>
      {steps.map((s) => (
        <li key={s.label} className={`trace-step ${s.state}`}>
          <div className="trace-dot"><i>{icon(s.state)}</i>{s.label}</div>
          <small>{s.detail}</small>
        </li>
      ))}
    </ol>
  );
}

export const COLORS = {
  ink: "#2F4BD8", teal: "#0F766E", orange: "#C2410C", gold: "#B45309", plum: "#7C3A6B",
  grey: "#8A95A6", line: "#8A95A633", axis: "#8A95A6",
};
