import Link from "next/link";
import { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-lg border border-line bg-surface ${className}`}>{children}</div>;
}

/** Card with the artifact's bold section heading inside it. */
export function Panel({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <Card className={`p-6 ${className}`}>
      {title && <h2 className="mb-5 text-base font-bold text-ink-900">{title}</h2>}
      {children}
    </Card>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-900">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-ink-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

const toneMap = {
  neutral: "bg-paper text-ink-700 ring-line",
  accent: "bg-accent-50 text-accent-700 ring-accent-200",
  good: "bg-good-50 text-good-700 ring-good-200",
  warn: "bg-warn-50 text-warn-700 ring-warn-200",
  bad: "bg-bad-50 text-bad-700 ring-bad-200",
} as const;
export type Tone = keyof typeof toneMap;

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${toneMap[tone]}`}>
      {children}
    </span>
  );
}

/** Full-width notice, as used for lead times / returned-for-revision / warnings. */
export function Notice({ tone, title, children }: { tone: Tone; title?: string; children?: ReactNode }) {
  return (
    <div className={`rounded-lg px-4 py-3 text-sm ring-1 ring-inset ${toneMap[tone]}`}>
      {title && <div className="mb-0.5 font-bold">{title}</div>}
      {children}
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  ...props
}: { children: ReactNode; variant?: "primary" | "secondary" | "good" | "warn" | "bad" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const styles = {
    primary: "bg-navy-800 text-white hover:bg-navy-900",
    secondary: "border border-line bg-surface text-ink-700 hover:bg-paper",
    good: "bg-good-700 text-white hover:brightness-110",
    warn: "bg-warn-700 text-white hover:brightness-110",
    bad: "bg-bad-700 text-white hover:brightness-110",
  }[variant];
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center rounded-md px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}

export function LinkButton({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "secondary" }) {
  const styles =
    variant === "primary" ? "bg-navy-800 text-white hover:bg-navy-900" : "border border-line bg-surface text-ink-700 hover:bg-paper";
  return (
    <Link href={href} className={`inline-flex items-center justify-center rounded-md px-4 py-2.5 text-sm font-semibold transition ${styles}`}>
      {children}
    </Link>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-ink-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-400">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "w-full rounded-md border border-line bg-[#fafafb] px-3.5 py-2.5 text-ink-900 placeholder:text-ink-400 focus:border-accent-500 focus:bg-surface focus:outline-none";

/** The artifact's pill toggle group. */
export function PillGroup<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
              on
                ? "border-accent-500 bg-accent-50 text-accent-700"
                : "border-line bg-surface text-ink-700 hover:border-ink-400"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="px-4 py-14 text-center text-ink-400">{children}</div>;
}

export function CampusChip({ name }: { name: string }) {
  const isHyd = name === "Hyderabad";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: isHyd ? "#a86a2a" : "#2a5599" }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: isHyd ? "#a86a2a" : "#2a5599" }} />
      {name}
    </span>
  );
}

/** KPI tile from the Reports screen. */
export function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-line bg-[#fafafb] p-5">
      <div className="text-sm text-ink-500">{label}</div>
      <div className="tabular mt-1.5 text-3xl font-bold text-ink-900">{value}</div>
      {sub && <div className="mt-1 text-xs text-ink-400">{sub}</div>}
    </div>
  );
}
