import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import { Lozenge } from "./jewel";
import { QuickLink } from "./quick-link";

export function PageHeader({
  title,
  subtitle,
  badge,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
            <Lozenge size={6} />
            {eyebrow}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-[34px] font-semibold leading-[1.1] md:text-[42px]">{title}</h1>
          {badge}
        </div>
        <div className="mt-3 flex items-center gap-2" aria-hidden>
          <span className="h-px w-12 bg-[linear-gradient(90deg,transparent,var(--gold-2))]" />
          <Lozenge size={5} className="text-gold" />
          <span className="h-px w-12 bg-[linear-gradient(90deg,var(--gold-2),transparent)]" />
        </div>
        {subtitle && <p className="mt-2.5 max-w-3xl text-[14px] leading-relaxed text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A small heading between groups of tiles or cards. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3.5 mt-9 flex items-center gap-3 first:mt-0">
      <Lozenge size={7} className="text-gold" />
      <h2 className="font-display text-[20px] font-semibold leading-none">{children}</h2>
      <div className="h-px flex-1 bg-[linear-gradient(90deg,var(--gold-2),transparent)] opacity-50" />
      {aside}
    </div>
  );
}

export function SourceBadge({ kind }: { kind: "live" | "sample" | "yours" }) {
  const map = {
    live: { dot: "bg-good", text: "Live · Google Sheets" },
    sample: { dot: "bg-warning", text: "Sample data" },
    yours: { dot: "bg-series-1", text: "Your data" },
  }[kind];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-2">
      <span className={`h-1.5 w-1.5 rounded-full ${map.dot}`} aria-hidden />
      {map.text}
    </span>
  );
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = "",
  pad = true,
  id,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className={`lux-card min-w-0 rounded-2xl border border-border bg-surface shadow-card ${className}`}>
      <span className="hairline-gold pointer-events-none absolute inset-x-6 top-0 h-px opacity-45" aria-hidden />
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3 px-5 pt-5 md:px-6">
          <div className="min-w-0 flex-1">
            {title && <h2 className="font-display text-[21px] font-semibold leading-tight tracking-[0.005em]">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
        </div>
      )}
      <div className={pad ? "p-5 md:px-6" : "pt-3"}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  note,
  href,
  tone,
  icon,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  href?: string;
  tone?: "critical" | "warning" | "good";
  icon?: string;
}) {
  const body = (
    <>
      <span className="hairline-gold absolute inset-x-5 top-0 h-px opacity-60" aria-hidden />
      <div className="flex min-h-8 items-center justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase leading-[1.3] tracking-[0.07em] text-ink-3">{label}</div>
        {icon && (
          <span className="bg-gold-leaf grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#1b1611] shadow-[0_2px_6px_-2px_rgba(120,84,25,0.5)]">
            <Icon name={icon} size={15} />
          </span>
        )}
      </div>
      <div className="num-display mt-1 text-[30px] leading-tight sm:text-[38px]">{value}</div>
      {note && (
        <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-ink-2">
          {tone && <StatusIcon tone={tone} />}
          <span>{note}</span>
        </div>
      )}
    </>
  );
  const cls = "relative block overflow-hidden rounded-2xl border border-border bg-surface px-4 pb-4 pt-4 shadow-card sm:px-5";
  return href ? (
    <Link href={href} className={`${cls} transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-gold/50 hover:shadow-lift hover:[background-image:radial-gradient(120%_80%_at_100%_0%,color-mix(in_srgb,var(--gold-2)_12%,transparent),transparent_60%)]`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function StatusIcon({ tone }: { tone: "critical" | "warning" | "good" | "serious" }) {
  const color = { critical: "var(--critical)", warning: "var(--warning)", good: "var(--good)", serious: "var(--serious)" }[tone];
  if (tone === "good")
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r="7" fill={color} />
        <path d="M4.8 8.2l2.1 2.1 4.3-4.4" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (tone === "critical")
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r="7" fill={color} />
        <path d="M8 4.3v4.4M8 11.2v.4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
      <path d="M8 1.5l7 12.5H1z" fill={color} />
      <path d="M8 6v3.6M8 11.6v.3" stroke="#0b0b0b" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function StatusPill({ tone, children }: { tone: "critical" | "warning" | "good" | "serious" | "neutral"; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]">
      {tone !== "neutral" ? <StatusIcon tone={tone} /> : <span className="h-2 w-2 rounded-full bg-axis" aria-hidden />}
      {children}
    </span>
  );
}

/** Load against capacity: fill colour carries severity, track is a lighter step of the same ramp. */
export function Meter({ value, max, label }: { value: number; max: number; label?: string }) {
  const ratio = max > 0 ? value / max : 0;
  const fill = ratio > 1 ? "var(--critical)" : ratio > 0.9 ? "var(--warning)" : "var(--series-1)";
  return (
    <div className="flex items-center gap-2" title={label}>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-series-1-track">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, ratio * 100)}%`, background: fill }} />
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-border bg-surface/60 px-4 py-10 text-center text-sm text-ink-2">{children}</div>;
}

export function ErrorBox({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-border bg-surface p-5 shadow-card">
      <StatusIcon tone="critical" />
      <div>
        <div className="font-medium">{title}</div>
        <div className="mt-1 text-sm text-ink-2">{message}</div>
      </div>
    </div>
  );
}

/** Horizontal bars, one series. Value at the bar tip; bars ≤ 24px, rounded data end. */
export function BarList({
  rows,
  format = (n: number) => n.toLocaleString("en-IN"),
  color = "var(--series-1)",
}: {
  rows: { label: ReactNode; value: number; note?: string; href?: string }[];
  format?: (n: number) => string;
  color?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-1">
      {rows.map((r, i) => {
        const w = (Math.max(0, r.value) / max) * 100;
        const content = (
          <div className="group grid grid-cols-[minmax(90px,34%)_1fr] items-center gap-3 rounded-md px-1 py-1 hover:bg-surface-2" title={r.note}>
            <div className="truncate text-[13px] text-ink-2">{r.label}</div>
            <div className="flex items-center gap-2">
              <div className="h-[14px] rounded-r-[4px]" style={{ width: `${w}%`, minWidth: r.value > 0 ? 2 : 0, background: color, maxWidth: "calc(100% - 64px)" }} />
              <span className="tnum text-[13px]">{format(r.value)}</span>
            </div>
          </div>
        );
        return r.href ? (
          <Link key={i} href={r.href} className="block">
            {content}
          </Link>
        ) : (
          <div key={i}>{content}</div>
        );
      })}
    </div>
  );
}

export function Tabs({ items }: { items: { href: string; label: ReactNode; active: boolean }[] }) {
  return (
    <div className="mb-6 flex flex-wrap gap-1.5">
      {items.map((t) => (
        <QuickLink
          key={t.href}
          href={t.href}
          scroll={false}
          aria-current={t.active ? "page" : undefined}
          className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
            t.active ? "border-onyx bg-onyx text-gold-1 shadow-card" : "border-border bg-surface text-ink-2 hover:border-gold/60 hover:text-ink"
          }`}
        >
          {t.label}
        </QuickLink>
      ))}
    </div>
  );
}

/** A file download from one of the dashboard's own routes (a real link, not client navigation). */
export function DownloadLink({ href, children, className = "btn btn-sm" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a className={className} href={href} download>
      {children}
    </a>
  );
}
