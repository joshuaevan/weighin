import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, GripVertical, Minus, Plus, ThumbsDown, ThumbsUp } from "lucide-react";
import { cn } from "../lib/format";
import type { Option } from "../lib/types";
import { RecTag, recBool, recKeys, recNumber, scaleOf, type InputProps } from "./shared";

// ---------- choice ----------
export function ChoiceInput({ q, value, onChange }: InputProps<string | undefined>) {
  const rec = recKeys(q)[0];
  return (
    <div role="radiogroup" aria-label="Options" className="space-y-2.5">
      {(q.options ?? []).map((o) => (
        <OptionCard key={o.k} o={o} rec={o.k === rec} selected={value === o.k} onSelect={() => onChange(o.k)} role="radio" />
      ))}
    </div>
  );
}

function OptionCard({ o, rec, selected, onSelect, role }: { o: Option; rec: boolean; selected: boolean; onSelect: () => void; role: "radio" | "checkbox" }) {
  const hasDetail = !!(o.detail || o.pros?.length || o.cons?.length);
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "group relative block w-full rounded-2xl border bg-surface p-4 text-left transition-[border-color,box-shadow,background-color] duration-150",
        selected ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line-2 hover:border-ink-3/40",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-px grid size-6 shrink-0 place-items-center text-[12px] font-semibold transition-colors",
            role === "radio" ? "rounded-full" : "rounded-md",
            selected ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2 ring-1 ring-line-2",
          )}
          aria-hidden
        >
          {selected ? <Check size={14} strokeWidth={3} /> : o.k}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[15px] leading-snug font-semibold text-ink">{o.label}</span>
            {rec ? <RecTag /> : null}
          </div>
          {hasDetail ? (
            <div className="mt-1.5 space-y-2 text-[14px] leading-relaxed text-ink-2">
              {o.detail ? <p>{o.detail}</p> : null}
              {o.pros?.length || o.cons?.length ? (
                <ul className="space-y-1">
                  {o.pros?.map((p, i) => (
                    <li key={`p${i}`} className="flex gap-2">
                      <Plus size={14} className="mt-[3px] shrink-0 text-ok" strokeWidth={2.6} aria-label="Pro" />
                      <span>{p}</span>
                    </li>
                  ))}
                  {o.cons?.map((c, i) => (
                    <li key={`c${i}`} className="flex gap-2">
                      <Minus size={14} className="mt-[3px] shrink-0 text-danger" strokeWidth={2.6} aria-label="Con" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </button>
  );
}

// ---------- multi ----------
export function MultiInput({ q, value, onChange }: InputProps<string[]>) {
  const recs = new Set(recKeys(q));
  const set = new Set(value ?? []);
  const toggle = (k: string) => {
    const next = new Set(set);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    // keep option order so the answer reads naturally
    onChange((q.options ?? []).map((o) => o.k).filter((x) => next.has(x)));
  };
  return (
    <div className="space-y-2.5">
      <p className="px-1 text-[13px] text-ink-3">Pick any that apply.</p>
      {(q.options ?? []).map((o) => (
        <OptionCard key={o.k} o={o} rec={recs.has(o.k)} selected={set.has(o.k)} onSelect={() => toggle(o.k)} role="checkbox" />
      ))}
    </div>
  );
}

// ---------- rank ----------
export function RankInput({ q, value, onChange }: InputProps<string[]>) {
  const order = value ?? [];
  const opts = new Map((q.options ?? []).map((o) => [o.k, o]));
  const recFirst = recKeys(q)[0];
  const refs = useRef(new Map<string, HTMLLIElement>());
  const [dragging, setDragging] = useState<string | null>(null);
  const orderRef = useRef(order);
  orderRef.current = order;

  const move = (k: string, dir: -1 | 1) => {
    const cur = orderRef.current;
    const i = cur.indexOf(k);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= cur.length) return;
    const next = [...cur];
    [next[i], next[j]] = [next[j], next[i]];
    orderRef.current = next;
    onChange(next);
  };
  const moveRef = useRef(move);
  moveRef.current = move;

  // Window listeners rather than pointer capture: reordering moves the row's DOM node,
  // which can drop capture mid-drag on some browsers.
  const onPointerDown = (k: string) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setDragging(k);
    const onMove = (ev: PointerEvent) => {
      const cur = orderRef.current;
      const i = cur.indexOf(k);
      const mid = (key?: string) => {
        const el = key ? refs.current.get(key) : undefined;
        if (!el) return undefined;
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2;
      };
      const up = mid(cur[i - 1]);
      const down = mid(cur[i + 1]);
      if (up !== undefined && ev.clientY < up) moveRef.current(k, -1);
      else if (down !== undefined && ev.clientY > down) moveRef.current(k, 1);
    };
    const onUp = () => {
      setDragging(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <div>
      <p className="mb-2.5 px-1 text-[13px] text-ink-3">Most important first. Drag the handle or use the arrows.</p>
      <ol className="space-y-2">
        {order.map((k, i) => {
          const o = opts.get(k);
          if (!o) return null;
          const lifted = dragging === k;
          return (
            <li
              key={k}
              ref={(el) => {
                if (el) refs.current.set(k, el);
                else refs.current.delete(k);
              }}
              className={cn(
                "flex items-center gap-1 rounded-2xl border bg-surface py-1.5 pr-1.5 pl-1 transition-[box-shadow,transform,border-color] duration-150",
                lifted ? "z-10 scale-[1.015] border-accent shadow-lg" : "border-line-2",
              )}
            >
              <span
                role="button"
                aria-label={`Drag to reorder ${o.label}`}
                tabIndex={-1}
                onPointerDown={onPointerDown(k)}
                className="grid h-11 w-9 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-ink-3 active:cursor-grabbing"
                data-noswipe
              >
                <GripVertical size={18} />
              </span>
              <span className="tabular w-6 shrink-0 text-center text-[15px] font-semibold text-ink-3">{i + 1}</span>
              <div className="min-w-0 flex-1 py-1.5">
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="text-[15px] leading-snug font-medium">{o.label}</span>
                  {k === recFirst ? <RecTag>Agent's top</RecTag> : null}
                </div>
                {o.detail ? <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-2">{o.detail}</p> : null}
              </div>
              <div className="flex shrink-0">
                <button
                  type="button"
                  onClick={() => move(k, -1)}
                  disabled={i === 0}
                  className="grid size-11 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 disabled:opacity-25"
                  aria-label={`Move ${o.label} up`}
                >
                  <ArrowUp size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => move(k, 1)}
                  disabled={i === order.length - 1}
                  className="grid size-11 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 disabled:opacity-25"
                  aria-label={`Move ${o.label} down`}
                >
                  <ArrowDown size={17} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ---------- yes / no ----------
export function YesNoInput({ q, value, onChange }: InputProps<boolean | undefined>) {
  const rec = recBool(q);
  const opt = (v: boolean) => {
    const on = value === v;
    const Icon = v ? ThumbsUp : ThumbsDown;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => onChange(v)}
        className={cn(
          "relative flex min-h-[88px] flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl border bg-surface text-[17px] font-semibold transition-[border-color,box-shadow,color] duration-150",
          on ? "border-accent text-ink shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line-2 text-ink-2 hover:border-ink-3/40",
        )}
      >
        <Icon size={20} className={on ? "text-accent" : "text-ink-3"} />
        {v ? "Yes" : "No"}
        {rec === v ? <RecTag className="absolute top-2 right-2" /> : null}
      </button>
    );
  };
  return (
    <div role="radiogroup" aria-label="Yes or no" className="flex gap-2.5">
      {opt(true)}
      {opt(false)}
    </div>
  );
}

// ---------- scale ----------
export function ScaleInput({ q, value, onChange }: InputProps<number | undefined>) {
  const { min, max, lo, hi } = scaleOf(q);
  const rec = recNumber(q);
  const steps = max - min + 1;
  if (steps > 11 || !Number.isInteger(min) || !Number.isInteger(max)) {
    const v = value ?? rec ?? Math.round((min + max) / 2);
    return (
      <div className="rounded-2xl border border-line-2 bg-surface p-4">
        <div className="tabular mb-3 text-center text-[32px] font-semibold tracking-tight">{value ?? "-"}</div>
        <input
          type="range"
          min={min}
          max={max}
          value={v}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-11 w-full accent-[var(--accent)]"
          aria-label="Value"
          data-noswipe
        />
        <div className="mt-1 flex justify-between text-[12px] text-ink-3">
          <span>
            {min}
            {lo ? ` · ${lo}` : ""}
          </span>
          {rec !== undefined ? <RecTag>Agent's pick: {rec}</RecTag> : null}
          <span>
            {hi ? `${hi} · ` : ""}
            {max}
          </span>
        </div>
      </div>
    );
  }
  const nums = Array.from({ length: steps }, (_, i) => min + i);
  return (
    <div>
      <div role="radiogroup" aria-label="Scale" className="flex gap-1.5">
        {nums.map((n) => {
          const on = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(n)}
              className={cn(
                "tabular relative min-h-14 min-w-0 flex-1 rounded-xl border text-[17px] font-semibold transition-[background-color,border-color,color] duration-150",
                on ? "border-accent bg-accent text-accent-ink" : "border-line-2 bg-surface text-ink-2 hover:border-ink-3/40",
              )}
            >
              {n}
              {rec === n && !on ? <span className="absolute inset-x-2 bottom-1.5 h-1 rounded-full bg-hl-strong" aria-label="Agent's pick" /> : null}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between gap-4 px-0.5 text-[12px] text-ink-3">
        <span>{lo ?? ""}</span>
        {rec !== undefined ? (
          <span className="text-center">
            <RecTag>Agent's pick: {rec}</RecTag>
          </span>
        ) : null}
        <span className="text-right">{hi ?? ""}</span>
      </div>
    </div>
  );
}

// ---------- text ----------
export function TextInput({ q, value, onChange }: InputProps<string>) {
  return (
    <div>
      <textarea
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        placeholder="Type or dictate your answer"
        className="block min-h-[120px] w-full resize-y rounded-2xl border border-line-2 bg-surface px-4 py-3 leading-relaxed outline-none transition-shadow placeholder:text-ink-3 focus:border-accent focus:ring-4 focus:ring-accent-soft"
        aria-label="Your answer"
        data-noswipe
      />
      {q.rec ? (
        <div className="mt-2 flex items-start gap-2 rounded-xl bg-hl-soft px-3 py-2.5 text-[14px]">
          <div className="min-w-0 flex-1">
            <RecTag>Agent's suggestion</RecTag>
            <p className="mt-0.5 text-ink-2">{q.rec}</p>
          </div>
          {value !== q.rec ? (
            <button type="button" onClick={() => onChange(q.rec!)} className="min-h-9 shrink-0 rounded-lg px-2.5 text-[13px] font-semibold text-ink hover:bg-surface">
              Use it
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
