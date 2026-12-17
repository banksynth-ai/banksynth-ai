import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { animate, AnimatePresence, motion, useInView } from "motion/react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { AlertCircle, ArrowDownRight, ArrowUpRight, Check, CheckCircle2, CircleSlash, Info, ShieldAlert, TriangleAlert, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useApp } from "../state";

export const C = {
  brand: "#1D4ED8", brandLight: "#6090FA", risk: "#E04F16", mitigate: "#0E9384", success: "#12B76A",
  warning: "#F79009", grid: "#98A2B333", axis: "#98A2B3",
};

/** Page enter animation: one orchestrated fade, children staggered. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: "easeOut" }}>
      {children}
    </motion.div>
  );
}

export function PageHead({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </header>
  );
}

export function Card({ title, description, actions, children, className = "", flat, foot }: {
  title?: ReactNode; description?: string; actions?: ReactNode; children?: ReactNode; className?: string; flat?: boolean; foot?: ReactNode;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className={`card-head ${flat ? "flat" : ""}`}>
          <div>{title && <h2 style={{ fontSize: 18 }}>{title}</h2>}{description && <p>{description}</p>}</div>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
      {foot && <div className="card-foot">{foot}</div>}
    </section>
  );
}

export type Tone = "gray" | "brand" | "success" | "error" | "warning" | "blue";
export function Badge({ children, tone = "gray", dot }: { children: ReactNode; tone?: Tone; dot?: boolean }) {
  return <span className={`badge ${tone}`}>{dot && <i className="dot" />}{children}</span>;
}

export function FeaturedIcon({ icon: I, tone = "brand", size = "md" }: { icon: LucideIcon; tone?: "brand" | "success" | "error" | "warning" | "gray"; size?: "md" | "lg" }) {
  return <span className={`ficon ${tone} ${size}`}><I size={size === "lg" ? 24 : 20} strokeWidth={2} /></span>;
}

export function Avatar({ name, size, tone, src }: { name: string; size?: "sm"; tone?: "brand"; src?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  if (src) return <span className={`avatar ${size ?? ""} has-photo`}><img src={src} alt={name} /></span>;
  return <span className={`avatar ${size ?? ""} ${tone ?? ""}`}>{initials}</span>;
}

/** Number that counts up when it scrolls into view. */
export function CountUp({ value, decimals = 0, suffix = "", prefix = "" }: { value: number; decimals?: number; suffix?: string; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1], onUpdate: setV });
    return () => c.stop();
  }, [inView, value]);
  const txt = v.toLocaleString("fr-FR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return <span ref={ref} className="num">{prefix}{txt}{suffix}</span>;
}

export function Sparkline({ data, color = C.brand, id }: { data: number[]; color?: string; id: string }) {
  const d = data.map((v, i) => ({ i, v }));
  return (
    <div className="spark">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={d} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
          <defs>
            <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.25} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#sp-${id})`} isAnimationActive />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Metric({ title, value, decimals, suffix, trend, trendLabel = "vs mois dernier", spark, sparkColor, id, good = "up", icon: I }: {
  title: string; value: number; decimals?: number; suffix?: string; trend?: number; trendLabel?: string;
  spark?: number[]; sparkColor?: string; id: string; good?: "up" | "down"; icon?: LucideIcon;
}) {
  const positive = trend !== undefined && ((trend >= 0 && good === "up") || (trend < 0 && good === "down"));
  return (
    <section className="card metric">
      <div className="metric-top">{title}{I && <I size={18} color="var(--text-4)" />}</div>
      <div className="metric-body">
        <div>
          <div className="metric-value"><CountUp value={value} decimals={decimals} suffix={suffix} /></div>
          {trend !== undefined && (
            <div className="metric-trend">
              <span className={`trend ${positive ? "up" : "down"}`}>
                {trend >= 0 ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}{Math.abs(trend).toLocaleString("fr-FR")} %
              </span>
              {trendLabel}
            </div>
          )}
        </div>
        {spark && <Sparkline data={spark} color={sparkColor ?? (positive ? C.success : C.risk)} id={id} />}
      </div>
    </section>
  );
}

export function ButtonGroup<T extends string>({ value, onChange, options, size }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; size?: "sm" }) {
  return (
    <div className={`btn-group ${size ?? ""}`} role="group">
      {options.map((o) => <button key={o.value} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className="switch" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function ScoreBar({ value }: { value: number }) {
  return (
    <div className="score-bar">
      <div className="track"><motion.i initial={{ width: 0 }} animate={{ width: `${Math.round(value * 100)}%` }} transition={{ duration: 0.6, ease: "easeOut" }} /></div>
      <span>{value.toFixed(2)}</span>
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <FeaturedIcon icon={icon} tone="gray" size="lg" />
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}

/** The path an explanation took through the cascade. */
export type StepState = "pass" | "fail" | "stop" | "skip" | "idle" | "run";
export function Trace({ steps }: { steps: { label: string; detail: string; state: StepState }[] }) {
  const icon = (s: StepState) =>
    s === "pass" ? <Check size={16} strokeWidth={3} /> : s === "fail" ? <X size={16} strokeWidth={3} />
      : s === "stop" ? <ShieldAlert size={15} /> : s === "skip" ? <CircleSlash size={14} /> : null;
  return (
    <ol className="trace" aria-label="Parcours de l'explication dans la cascade">
      {steps.map((s, i) => (
        <motion.li key={s.label} className={s.state} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
          <span className="node">{icon(s.state)}</span>
          <b>{s.label}</b>
          <small>{s.detail}</small>
        </motion.li>
      ))}
    </ol>
  );
}

export function Toaster() {
  const { toasts, dismiss, t: tr } = useApp();
  const icon = { success: CheckCircle2, error: AlertCircle, info: Info, warning: TriangleAlert };
  const tone = { success: "success", error: "error", info: "brand", warning: "warning" } as const;
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div key={t.id} className="toast" layout initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} transition={{ type: "spring", stiffness: 400, damping: 32 }}>
            <FeaturedIcon icon={icon[t.tone]} tone={tone[t.tone]} />
            <div style={{ flex: 1 }}><b>{t.title}</b>{t.body && <p>{t.body}</p>}</div>
            <button className="btn ghost icon sm" onClick={() => dismiss(t.id)} aria-label={tr("Fermer", "Close")}><X size={18} /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const head = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [head.join(";"), ...rows.map((r) => head.map((h) => esc(r[h])).join(";"))].join("\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
