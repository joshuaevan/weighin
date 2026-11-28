import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { cn } from "../lib/format";
import { PALETTE, projectColor, projectLabel, setScope, useScope, useTax, type TaxIndex } from "../lib/taxonomy";
import { Button, Sheet } from "./ui";

// ---------- small marks ----------
export function Dot({ color, size = 8, className }: { color: string; size?: number; className?: string }) {
  return <span aria-hidden className={cn("inline-block shrink-0 rounded-full", className)} style={{ width: size, height: size, background: color }} />;
}

export function ProjectTag({ slug, tax, className }: { slug?: string; tax: TaxIndex; className?: string }) {
  if (!slug) return null;
  const p = tax.project(slug);
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 font-medium text-ink-2", className)}>
      <Dot color={projectColor(p ?? { slug })} />
      <span className="truncate">{projectLabel(p, slug)}</span>
    </span>
  );
}

/** Primary category chip, or a fainter one for secondary categories. */
export function CatChip({ slug, tax, faint }: { slug: string; tax: TaxIndex; faint?: boolean }) {
  const c = tax.cat(slug);
  return (
    <span
      className={cn(
        "inline-flex h-[22px] max-w-[160px] items-center rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap",
        faint ? "border border-line-2 text-ink-3" : "bg-accent-soft text-accent",
      )}
      title={c ? `${c.grp} > ${c.name}` : slug}
    >
      <span className="truncate">{c?.name ?? slug}</span>
    </span>
  );
}

// ---------- form fields ----------
export const fieldClass =
  "block min-h-12 w-full rounded-xl border border-line-2 bg-surface px-3.5 outline-none transition-shadow placeholder:text-ink-3 focus:border-accent focus:ring-4 focus:ring-accent-soft disabled:opacity-50";

export function FieldLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <span className="mb-1.5 flex items-baseline justify-between gap-3 px-0.5">
      <span className="text-[13px] font-medium text-ink-2">{children}</span>
      {hint ? <span className="text-[12px] text-ink-3">{hint}</span> : null}
    </span>
  );
}

/** Native select with optgroups: the phone's own picker is the best grouped list there is. */
export function CategorySelect({
  tax,
  value,
  onChange,
  label,
  placeholder = "Choose a category",
  exclude = [],
  disabled,
  className,
}: {
  tax: TaxIndex;
  value: string;
  onChange: (slug: string) => void;
  label: string;
  placeholder?: string;
  exclude?: string[];
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} disabled={disabled} className={cn(fieldClass, "appearance-none pr-10")}>
        <option value="">{placeholder}</option>
        {tax.groups.map((g) => (
          <optgroup key={g.grp} label={g.grp}>
            {g.cats
              .filter((c) => !exclude.includes(c.slug) || c.slug === value)
              .map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-ink-3" />
    </div>
  );
}

/**
 * Text input with a list of existing names. Typing a name that isn't there offers to create it.
 * Commits on pick or Enter; Escape restores the current value.
 */
export function Combobox({
  value,
  options,
  onCommit,
  label,
  placeholder,
  createLabel = (s: string) => `Create "${s}"`,
  clearLabel,
  disabled,
  renderOption,
}: {
  value: string;
  options: { value: string; label: string; meta?: string }[];
  onCommit: (v: string | null) => void;
  label: string;
  placeholder?: string;
  createLabel?: (s: string) => string;
  clearLabel?: string;
  disabled?: boolean;
  renderOption?: (o: { value: string; label: string; meta?: string }) => ReactNode;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [up, setUp] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  // Near the bottom of the screen (inside a bottom sheet, say) the list opens upward.
  const openList = () => {
    const r = wrap.current?.getBoundingClientRect();
    setUp(!!r && window.innerHeight - r.bottom < 280 && r.top > 280);
    setOpen(true);
  };
  useEffect(() => setText(value), [value]);

  const t = text.trim();
  const matches = useMemo(() => {
    const low = t.toLowerCase();
    const list = options.filter((o) => !low || t === value || o.label.toLowerCase().includes(low));
    return list.slice(0, 30);
  }, [options, t, value]);
  const exact = options.some((o) => o.label.toLowerCase() === t.toLowerCase());
  type Row = { kind: "opt"; o: (typeof options)[number] } | { kind: "create" } | { kind: "clear" };
  const rows: Row[] = [
    ...matches.map((o) => ({ kind: "opt" as const, o })),
    ...(t && !exact ? [{ kind: "create" as const }] : []),
    ...(clearLabel && value ? [{ kind: "clear" as const }] : []),
  ];

  const commit = (r: Row | undefined) => {
    setOpen(false);
    if (!r) return;
    if (r.kind === "opt") {
      setText(r.o.label);
      if (r.o.label !== value) onCommit(r.o.value);
    } else if (r.kind === "create") {
      if (t !== value) onCommit(t);
    } else {
      setText("");
      onCommit(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) {
        setOpen(false);
        setText(value);
      }
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open, value]);

  return (
    <div ref={wrap} className="relative">
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={label}
        aria-autocomplete="list"
        value={text}
        disabled={disabled}
        placeholder={placeholder}
        onFocus={() => {
          openList();
          setActive(0);
        }}
        onChange={(e) => {
          setText(e.target.value);
          if (!open) openList();
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(a + 1, rows.length - 1)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
          else if (e.key === "Enter") {
            e.preventDefault();
            commit(t && !exact && !matches.length ? { kind: "create" } : rows[active]);
          } else if (e.key === "Escape") {
            setText(value);
            setOpen(false);
          }
        }}
        className={cn(fieldClass, "pr-10")}
      />
      <ChevronDown size={16} className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-ink-3" />
      {open && rows.length ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          className={cn(
            "fade-in absolute inset-x-0 z-30 max-h-64 overflow-y-auto rounded-xl border border-line-2 bg-bg-elev p-1 shadow-lg",
            up ? "bottom-full mb-1.5" : "top-full mt-1.5",
          )}
        >
          {rows.map((r, i) => (
            <li key={r.kind === "opt" ? r.o.value : r.kind} role="option" aria-selected={i === active}>
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => commit(r)}
                onMouseEnter={() => setActive(i)}
                className={cn("flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-[14px]", i === active && "bg-surface-2")}
              >
                {r.kind === "opt" ? (
                  <>
                    <span className="min-w-0 flex-1 truncate">{renderOption ? renderOption(r.o) : r.o.label}</span>
                    {r.o.meta ? <span className="shrink-0 text-[12px] text-ink-3">{r.o.meta}</span> : null}
                    {r.o.label === value ? <Check size={15} className="shrink-0 text-accent" /> : null}
                  </>
                ) : r.kind === "create" ? (
                  <>
                    <Plus size={15} className="shrink-0 text-accent" />
                    <span className="truncate font-medium text-accent">{createLabel(t)}</span>
                  </>
                ) : (
                  <>
                    <X size={15} className="shrink-0 text-ink-3" />
                    <span className="text-ink-2">{clearLabel}</span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function ColorPicker({ value, onChange, label = "Color" }: { value?: string | null; onChange: (c: string) => void; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {PALETTE.map((c) => {
        const on = value?.toLowerCase() === c;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={c}
            onClick={() => onChange(c)}
            className={cn("grid size-10 place-items-center rounded-full transition-transform active:scale-95", on && "ring-2 ring-ink ring-offset-2 ring-offset-bg-elev")}
            style={{ background: c }}
          >
            {on ? <Check size={16} strokeWidth={3} className="text-white" /> : null}
          </button>
        );
      })}
    </div>
  );
}

/** In-app confirmation. Never window.confirm(). */
export function ConfirmSheet({
  open,
  onClose,
  title,
  body,
  confirmLabel,
  onConfirm,
  busy,
  danger = true,
  error,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  busy?: boolean;
  danger?: boolean;
  error?: unknown;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="space-y-5">
        <div className="text-[15px] leading-relaxed text-ink-2">{body}</div>
        {error ? <p className="text-[13px] text-danger">{(error as Error).message}</p> : null}
        <div className="grid grid-cols-2 gap-2.5">
          <Button size="lg" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="lg" variant={danger ? "danger" : "primary"} onClick={onConfirm} disabled={busy} className={danger ? "border-danger/40 bg-danger-soft" : undefined}>
            {busy ? "Working" : confirmLabel}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

// ---------- the project switcher ----------
export function ProjectSwitcher({ variant }: { variant: "sidebar" | "header" }) {
  const tax = useTax();
  const scope = useScope();
  const [open, setOpen] = useState(false);
  const cur = tax.project(scope);
  const totalOpen = (tax.data?.projects ?? []).reduce((n, p) => n + (p.open ?? 0), 0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const pick = (slug: string) => {
    setScope(slug);
    setOpen(false);
  };

  const panel = (
        <>
          <div className={cn("backdrop-in fixed inset-0 z-40", variant === "header" && "bg-black/35")} onClick={() => setOpen(false)} />
          <div
            role="listbox"
            aria-label="Projects"
            className={cn(
              "z-50 overflow-y-auto border border-line bg-bg-elev p-2 shadow-lg",
              variant === "header"
                ? "sheet-in pb-safe fixed inset-x-0 bottom-0 max-h-[78dvh] rounded-t-3xl"
                : "fade-in absolute top-full left-0 mt-1.5 max-h-[70vh] w-72 rounded-2xl",
            )}
          >
            {variant === "header" ? <div className="mx-auto mt-0.5 mb-2 h-1 w-9 rounded-full bg-line-2" /> : null}
            <SwitchRow on={!scope} onClick={() => pick("")} label="All projects" count={totalOpen} dot={<span className="size-2 rounded-full bg-ink-3/50" />} />
            {tax.projectsByOrg.map((g) => (
              <div key={g.org?.slug ?? "_none"} className="mt-2">
                <div className="flex items-center gap-2 px-3 pt-2 pb-1 text-[11px] font-semibold tracking-[0.06em] text-ink-3 uppercase">
                  {g.org?.color ? <Dot color={g.org.color} size={6} /> : null}
                  {g.org?.name ?? (tax.projectsByOrg.length > 1 ? "No org" : "Projects")}
                </div>
                {g.projects.map((p) => (
                  <SwitchRow key={p.slug} on={scope === p.slug} onClick={() => pick(p.slug)} label={projectLabel(p)} count={p.open} dot={<Dot color={projectColor(p)} />} />
                ))}
              </div>
            ))}
            {!tax.data?.projects.length && !tax.isPending ? (
              <p className="px-3 py-3 text-[13px] text-ink-3">Projects appear here once an agent asks a question or logs a decision with one.</p>
            ) : null}
          </div>
        </>
      );

  return (
    <div className={cn("relative", variant === "header" && "min-w-0")}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex items-center gap-2 text-left transition-colors",
          variant === "sidebar"
            ? "min-h-11 w-full rounded-xl border border-line-2 bg-surface px-3 shadow-sm hover:bg-surface-2"
            : "min-h-10 max-w-[190px] rounded-full border border-line-2 bg-surface px-3 text-[13px]",
        )}
      >
        {scope ? <Dot color={projectColor(cur ?? { slug: scope })} /> : <span className="grid size-2 shrink-0 place-items-center rounded-full bg-ink-3/50" aria-hidden />}
        <span className={cn("min-w-0 flex-1 truncate font-medium", variant === "sidebar" ? "text-[14px]" : "")}>{scope ? projectLabel(cur, scope) : "All projects"}</span>
        <ChevronDown size={15} className={cn("shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>

      {open ? (variant === "header" ? createPortal(panel, document.body) : panel) : null}
    </div>
  );
}

function SwitchRow({ on, onClick, label, count, dot }: { on: boolean; onClick: () => void; label: string; count?: number; dot: ReactNode }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={on}
      onClick={onClick}
      className={cn("flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[14px] transition-colors hover:bg-surface-2", on && "bg-surface-2")}
    >
      <span className="grid w-3 place-items-center">{dot}</span>
      <span className={cn("min-w-0 flex-1 truncate", on ? "font-semibold text-ink" : "font-medium text-ink-2")}>{label}</span>
      {count ? <span className="tabular rounded-full bg-accent-soft px-1.5 py-px text-[11px] font-semibold text-accent">{count}</span> : null}
      {on ? <Check size={15} className="text-accent" /> : null}
    </button>
  );
}
