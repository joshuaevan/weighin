import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X } from "lucide-react";
import { clientName, cn, initials, modelName } from "../lib/format";
import type { Size } from "../lib/types";

// ---------- buttons ----------
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "quiet" | "danger";
  size?: "md" | "lg" | "sm";
  icon?: ReactNode;
};

export function btnClass(variant: BtnProps["variant"] = "secondary", size: BtnProps["size"] = "md", className?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap",
    "transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-out active:scale-[0.98]",
    "disabled:opacity-45 disabled:active:scale-100",
    size === "lg" && "min-h-12 px-5 text-[15px]",
    size === "md" && "min-h-11 px-4 text-[14px]",
    size === "sm" && "min-h-9 px-3 text-[13px] rounded-lg",
    variant === "primary" && "bg-ink text-bg shadow-sm hover:opacity-90",
    variant === "secondary" && "bg-surface text-ink border border-line-2 shadow-sm hover:bg-surface-2",
    variant === "ghost" && "text-ink-2 hover:bg-surface-2 hover:text-ink",
    variant === "quiet" && "text-ink-2 hover:text-ink",
    variant === "danger" && "bg-surface text-danger border border-line-2 hover:bg-danger-soft",
    className,
  );
}

export function Button({ variant = "secondary", size = "md", icon, className, children, ...rest }: BtnProps) {
  return (
    <button {...rest} className={btnClass(variant, size, className)}>
      {icon}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      {...rest}
      className={cn(
        "inline-grid size-11 place-items-center rounded-xl text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-35",
        className,
      )}
    >
      {children}
    </button>
  );
}

// ---------- chips and badges ----------
export function Chip({ children, tone = "neutral", className, dashed }: { children: ReactNode; tone?: "neutral" | "accent" | "warn" | "ok" | "hl" | "danger"; className?: string; dashed?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full px-2 text-[12px] font-medium leading-none whitespace-nowrap",
        dashed ? "border border-dashed" : "border",
        tone === "neutral" && "border-line-2 text-ink-2 bg-surface",
        tone === "accent" && "border-accent-line text-accent bg-accent-soft",
        tone === "warn" && "border-transparent text-warn bg-warn-soft",
        tone === "ok" && "border-transparent text-ok bg-ok-soft",
        tone === "hl" && "border-transparent text-hl-ink bg-hl-soft",
        tone === "danger" && "border-transparent text-danger bg-danger-soft",
        className,
      )}
    >
      {children}
    </span>
  );
}

const SIZE_LEVEL: Record<Size, number> = { minor: 1, moderate: 2, major: 3, critical: 4 };
const SIZE_LABEL: Record<Size, string> = { minor: "Minor", moderate: "Moderate", major: "Major", critical: "Critical" };

/** Four ascending bars, filled up to the decision's size. */
export function SizePip({ size, withLabel, className }: { size: Size; withLabel?: boolean; className?: string }) {
  const lvl = SIZE_LEVEL[size] ?? 2;
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} title={`${SIZE_LABEL[size]} impact`}>
      <span className="inline-flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className="w-[3px] rounded-full"
            style={{ height: 4 + i * 2.5, background: i <= lvl ? `var(--size-${size})` : "var(--line-2)" }}
          />
        ))}
      </span>
      {withLabel ? <span className="text-[12px] font-medium text-ink-2">{SIZE_LABEL[size]}</span> : <span className="sr-only">{SIZE_LABEL[size]}</span>}
    </span>
  );
}

export function sizeLabel(s: Size) {
  return SIZE_LABEL[s];
}

const ORIGIN_LABEL: Record<string, string> = { asked: "Asked", chat: "Chat", auto: "Auto", compaction: "Compaction" };

/** Auto and compaction decisions were saved by an agent on its own: lighter and dashed until a human confirms. */
export function OriginBadge({ origin, confirmed }: { origin: string; confirmed: boolean }) {
  const tentative = (origin === "auto" || origin === "compaction") && !confirmed;
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center rounded-md px-1.5 text-[11px] font-semibold tracking-wide uppercase whitespace-nowrap",
        tentative ? "border border-dashed border-ink-3/60 text-ink-3" : "border border-transparent",
        !tentative && origin === "asked" && "bg-accent-soft text-accent",
        !tentative && origin !== "asked" && "bg-surface-2 text-ink-2",
      )}
      title={tentative ? "Saved by an agent, not confirmed yet" : undefined}
    >
      {ORIGIN_LABEL[origin] ?? origin}
    </span>
  );
}

export function Avatar({ name, size = 24, className }: { name?: string; size?: number; className?: string }) {
  if (!name) return null;
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-accent ring-1 ring-accent-line", className)}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

export function ModelChip({ model, client, compact }: { model?: string; client?: string; compact?: boolean }) {
  if (!model && !client) return null;
  const label = model ? modelName(model) : clientName(client);
  return (
    <span
      className="inline-flex h-6 max-w-full items-center gap-1.5 rounded-md bg-surface-2 px-2 text-[12px] font-medium text-ink-2"
      title={[model, client].filter(Boolean).join(" via ")}
    >
      <span className="size-1.5 shrink-0 rounded-[2px] bg-ink-3" aria-hidden />
      <span className="truncate">{label}</span>
      {!compact && model && client ? <span className="truncate text-ink-3">{clientName(client)}</span> : null}
    </span>
  );
}

// ---------- progress ----------
export function Ring({ value, total, size = 40, stroke = 3.5 }: { value: number; total: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = total ? value / total : 0;
  const done = total > 0 && value >= total;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-label={`${value} of ${total} answered`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={done ? "var(--ok)" : "var(--accent)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 500ms var(--ease-out-soft)" }}
        />
      </svg>
      <span className="tabular absolute text-[11px] font-semibold text-ink-2">
        {value}/{total}
      </span>
    </span>
  );
}

// ---------- states ----------
export function Empty({ title, body, action, icon }: { title: string; body?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="fade-in flex flex-col items-center px-6 py-14 text-center">
      {icon ? <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-surface-2 text-ink-3">{icon}</div> : null}
      <h3 className="serif text-[22px] font-medium text-ink">{title}</h3>
      {body ? <p className="mt-2 max-w-sm text-[14px] text-ink-2">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Something went wrong.";
  return (
    <div className="rounded-2xl border border-line-2 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">
      <div className="flex items-center justify-between gap-3">
        <span>{msg}</span>
        {onRetry ? (
          <button className="min-h-9 rounded-lg px-2 font-medium underline underline-offset-2" onClick={onRetry}>
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-surface-2", className)} />;
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between px-1">
      <h2 className="text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">{children}</h2>
      {right}
    </div>
  );
}

// ---------- sheet ----------
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const t = window.setTimeout(() => ref.current?.querySelector<HTMLElement>("input,button,textarea")?.focus(), 30);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(t);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="backdrop-in absolute inset-0 bg-black/35 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={ref}
        className="sheet-in pb-safe relative w-full max-w-md rounded-t-3xl border border-line bg-bg-elev shadow-lg sm:rounded-3xl sm:pb-0"
      >
        <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-line-2 sm:hidden" />
        <div className="flex items-center justify-between px-5 pt-3 pb-1 sm:pt-5">
          <h2 className="serif text-[22px] font-medium">{title}</h2>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <X size={18} />
          </IconButton>
        </div>
        <div className="px-5 pt-2 pb-6">{children}</div>
      </div>
    </div>
  );
}

// ---------- segmented control ----------
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "md",
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
  size?: "md" | "sm";
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-xl bg-surface-2 p-[3px]", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex-1 rounded-[9px] px-3 font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-150",
              size === "md" ? "min-h-10 text-[13px]" : "min-h-8 text-[12px]",
              on ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <BrandMark size={30} />
      <span className="text-[16px] font-bold tracking-[-0.02em]">
        Weigh<span className="text-violet">In</span>
      </span>
    </span>
  );
}

/** The WeighIn symbol (brand/symbol.svg). Two inputs, one checked decision. */
export function BrandMark({ size = 28, className }: { size?: number; className?: string }) {
  // Unique per instance: the sidebar copy is display:none on phones, and gradients defined
  // inside a hidden SVG don't paint for anyone referencing them by a shared id.
  const id = `wi${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg viewBox="80 230 1090 820" width={size} height={(size * 820) / 1090} className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}-c`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#00D2FF" /><stop offset="1" stopColor="#00A3F0" /></linearGradient>
        <linearGradient id={`${id}-v`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8457F7" /><stop offset="1" stopColor="#5B2EFF" /></linearGradient>
        <linearGradient id={`${id}-l`} x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stopColor="#7DD3FC" /><stop offset="1" stopColor="#3B9CFF" /></linearGradient>
        <linearGradient id={`${id}-r`} x1="1" y1="0" x2="0.4" y2="1"><stop offset="0" stopColor="#C4B5FD" /><stop offset="1" stopColor="#8B5CF6" /></linearGradient>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3B32B8" /><stop offset="1" stopColor="#1B1466" /></linearGradient>
      </defs>
      <path d="M250 450 C 262 640, 390 770, 560 815" fill="none" stroke={`url(#${id}-l)`} strokeWidth="150" strokeLinecap="round" />
      <path d="M1002 450 C 990 640, 862 770, 692 815" fill="none" stroke={`url(#${id}-r)`} strokeWidth="150" strokeLinecap="round" />
      <circle cx="250" cy="447" r="145" fill={`url(#${id}-c)`} />
      <circle cx="1002" cy="447" r="145" fill={`url(#${id}-v)`} />
      <rect x="-158" y="-158" width="316" height="316" rx="62" transform="translate(621 779) rotate(45)" fill={`url(#${id}-g)`} />
      <path d="M552 782 L603 834 L707 729" fill="none" stroke="#F8FAFC" strokeWidth="50" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
