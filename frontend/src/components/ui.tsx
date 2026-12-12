import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, demo = true }: { title: string; subtitle?: string; demo?: boolean }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {demo && <span className="demo-flag" title="À remplacer par les résultats mesurés">Données de démonstration</span>}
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

export function Kpi({ value, label, status, tone = "ink" }: { value: string; label: string; status?: string; tone?: "ink" | "teal" | "orange" | "gold" }) {
  return (
    <div className={`kpi tone-${tone}`}>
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

export const COLORS = { ink: "#14213D", teal: "#0F766E", orange: "#C2410C", gold: "#B7791F", plum: "#7C3A6B", grey: "#94A3B8", line: "#E2E8F0" };
