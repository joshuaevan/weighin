import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CheckCheck, Pencil, X } from "lucide-react";
import { endpoints, keys, queryClient } from "../lib/api";
import { cn } from "../lib/format";
import type { Item, Question, ReviewDraft, Session, Verdict } from "../lib/types";
import { Button } from "../components/ui";
import { reviewCounts, type InputProps } from "./shared";

/**
 * Saves review progress in the background so a long list survives a closed tab.
 * Changes are batched for half a second; a failed save is retried with the next one.
 */
function useDraftSaver(q: Question) {
  const pending = useRef<Record<string, Verdict | null>>({});
  const timer = useRef<number | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  // Once answered, the answer is the record; edits stay local until the human saves again.
  const live = q.status !== "answered";

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const items = pending.current;
    if (!Object.keys(items).length) return;
    pending.current = {};
    endpoints
      .saveDraft(q.id, items)
      .then((saved) => {
        setFailed(false);
        queryClient.setQueryData<Session>(keys.session(q.session.slice(1)), (old) =>
          old ? { ...old, questions: old.questions?.map((x) => (x.id === saved.id ? { ...x, draft: saved.draft } : x)) } : old,
        );
      })
      .catch(() => {
        pending.current = { ...items, ...pending.current };
        setFailed(true);
      });
  }, [q.id, q.session]);

  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  const queue = useCallback(
    (patch: Record<string, Verdict | null>) => {
      if (!live) return;
      Object.assign(pending.current, patch);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 500);
    },
    [flush, live],
  );
  return { queue, failed };
}

export function ReviewInput({ q, value, onChange }: InputProps<ReviewDraft>) {
  const items = q.items ?? [];
  const v = value ?? {};
  const counts = reviewCounts(q, v);
  const done = counts.total - counts.left;
  const [cursor, setCursor] = useState<string | undefined>(() => (items.find((it) => v[it.k] === undefined) ?? items[0])?.k);
  const [editing, setEditing] = useState<string | undefined>();
  const [hideDone, setHideDone] = useState(false);
  const { queue, failed } = useDraftSaver(q);
  const rows = useRef(new Map<string, HTMLLIElement>());

  const visible = hideDone ? items.filter((it) => v[it.k] === undefined || it.k === editing) : items;

  const focusRow = (k: string | undefined) => {
    setCursor(k);
    if (k) window.requestAnimationFrame(() => rows.current.get(k)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  /** Next item without a verdict after k, wrapping around. Stays put when everything is reviewed. */
  const nextOpen = (k: string, draft: ReviewDraft) => {
    const i = items.findIndex((it) => it.k === k);
    for (let n = 1; n <= items.length; n++) {
      const it = items[(i + n) % items.length];
      if (draft[it.k] === undefined) return it.k;
    }
    return k;
  };

  const set = (k: string, verdict: Verdict | null) => {
    const next = { ...v };
    if (verdict === null) delete next[k];
    else next[k] = verdict;
    onChange(next);
    queue({ [k]: verdict });
    setEditing(undefined);
    focusRow(verdict === null ? k : nextOpen(k, next));
  };

  // Tapping the verdict an item already has takes it back.
  const toggle = (k: string, verdict: boolean) => set(k, v[k] === verdict ? null : verdict);

  const commitEdit = (it: Item, text: string) => {
    const t = text.trim();
    if (!t) return setEditing(undefined);
    set(it.k, t === it.text ? true : t);
  };

  const keepRest = () => {
    const patch: Record<string, Verdict> = {};
    for (const it of items) if (v[it.k] === undefined) patch[it.k] = true;
    onChange({ ...v, ...patch });
    queue(patch);
  };

  // Keyboard: Y keep, N reject, E edit, arrows move. Handlers read the latest state through a ref.
  const act = useRef({ toggle, focusRow, setEditing, cursor, visible });
  act.current = { toggle, focusRow, setEditing, cursor, visible };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select,[contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const a = act.current;
      const key = e.key.toLowerCase();
      if (key === "arrowdown" || key === "arrowup") {
        const i = a.visible.findIndex((it) => it.k === a.cursor);
        const to = a.visible[Math.max(0, Math.min(a.visible.length - 1, i + (key === "arrowdown" ? 1 : -1)))];
        if (to) a.focusRow(to.k);
      } else if (!a.cursor) return;
      else if (key === "y") a.toggle(a.cursor, true);
      else if (key === "n") a.toggle(a.cursor, false);
      else if (key === "e") a.setEditing(a.cursor);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div data-noswipe>
      <div className="mb-3">
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="tabular text-[13px] text-ink-2">
            <span className="font-semibold text-ink">{done}</span> of {counts.total} reviewed
            {done ? (
              <span className="text-ink-3">
                {" "}
                · {[counts.kept ? `${counts.kept} kept` : "", counts.changed ? `${counts.changed} changed` : "", counts.rejected ? `${counts.rejected} rejected` : ""]
                  .filter(Boolean)
                  .join(", ")}
              </span>
            ) : null}
          </p>
          {done && counts.left ? (
            <button
              type="button"
              onClick={() => setHideDone(!hideDone)}
              aria-pressed={hideDone}
              className="min-h-9 shrink-0 rounded-lg px-2 text-[13px] font-medium text-ink-2 hover:text-ink"
            >
              {hideDone ? "Show all" : "Hide reviewed"}
            </button>
          ) : null}
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line-2" aria-hidden>
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
            style={{ width: `${counts.total ? (done / counts.total) * 100 : 0}%`, background: counts.left ? undefined : "var(--ok)" }}
          />
        </div>
        <p className="mt-2 hidden px-1 text-[12px] text-ink-3 lg:block">Keys: Y keep, E edit, N reject, arrows to move.</p>
        {failed ? <p className="mt-2 px-1 text-[12px] text-warn">Progress isn't saving right now. It will retry with your next change.</p> : null}
      </div>

      <ol className="space-y-1.5">
        {visible.map((it) => (
          <Row
            key={it.k}
            it={it}
            verdict={v[it.k]}
            active={cursor === it.k}
            editing={editing === it.k}
            rowRef={(el) => {
              if (el) rows.current.set(it.k, el);
              else rows.current.delete(it.k);
            }}
            onFocus={() => setCursor(it.k)}
            onKeep={() => toggle(it.k, true)}
            onReject={() => toggle(it.k, false)}
            onEdit={() => {
              setCursor(it.k);
              setEditing(editing === it.k ? undefined : it.k);
            }}
            onCommit={(text) => commitEdit(it, text)}
            onCancel={() => setEditing(undefined)}
          />
        ))}
      </ol>

      {counts.left ? (
        <Button className="mt-3 w-full" onClick={keepRest} icon={<CheckCheck size={16} />}>
          {done ? `Keep the other ${counts.left}` : `Keep all ${counts.total}`}
        </Button>
      ) : null}
    </div>
  );
}

function Row({
  it,
  verdict,
  active,
  editing,
  rowRef,
  onFocus,
  onKeep,
  onReject,
  onEdit,
  onCommit,
  onCancel,
}: {
  it: Item;
  verdict: Verdict | undefined;
  active: boolean;
  editing: boolean;
  rowRef: (el: HTMLLIElement | null) => void;
  onFocus: () => void;
  onKeep: () => void;
  onReject: () => void;
  onEdit: () => void;
  onCommit: (text: string) => void;
  onCancel: () => void;
}) {
  const changed = typeof verdict === "string";
  const rejected = verdict === false;
  return (
    <li
      ref={rowRef}
      onClick={onFocus}
      aria-current={active || undefined}
      className={cn(
        "scroll-mt-32 scroll-mb-28 rounded-2xl border bg-surface py-1.5 pr-1.5 pl-3 transition-[border-color,box-shadow,background-color] duration-150",
        active ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line-2",
        verdict !== undefined && !active && "bg-bg-elev",
      )}
    >
      <div className="flex items-center gap-2.5">
        <span className="tabular min-w-6 shrink-0 text-right text-[12px] text-ink-3">{it.k}</span>
        <div className="min-w-0 flex-1 py-1.5">
          {changed ? (
            <>
              <p className="text-[15px] leading-snug font-medium break-words text-ink">{verdict}</p>
              <p className="mt-0.5 text-[13px] leading-snug break-words text-ink-3 line-through">{it.text}</p>
            </>
          ) : (
            <p className={cn("text-[15px] leading-snug font-medium break-words", rejected ? "text-ink-3 line-through" : "text-ink")}>{it.text}</p>
          )}
          {it.note ? <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{it.note}</p> : null}
        </div>
        <div className="flex shrink-0 gap-0.5">
          <VerdictButton label={`Keep ${it.text}`} on={verdict === true} tone="ok" onClick={onKeep}>
            <Check size={18} strokeWidth={2.6} />
          </VerdictButton>
          <VerdictButton label={`Edit ${it.text}`} on={changed || editing} tone="accent" onClick={onEdit}>
            <Pencil size={16} />
          </VerdictButton>
          <VerdictButton label={`Reject ${it.text}`} on={rejected} tone="danger" onClick={onReject}>
            <X size={18} strokeWidth={2.6} />
          </VerdictButton>
        </div>
      </div>
      {editing ? (
        <EditBox it={it} initial={changed ? verdict : it.text} onCommit={onCommit} onCancel={onCancel} />
      ) : it.alts?.length && verdict === undefined ? (
        <AltChips alts={it.alts} onPick={onCommit} className="pb-1.5 pl-[34px]" />
      ) : null}
    </li>
  );
}

function VerdictButton({ label, on, tone, onClick, children }: { label: string; on: boolean; tone: "ok" | "accent" | "danger"; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "grid size-11 place-items-center rounded-xl transition-colors duration-150",
        !on && "text-ink-3 hover:bg-surface-2 hover:text-ink",
        on && tone === "ok" && "bg-ok-soft text-ok",
        on && tone === "accent" && "bg-accent-soft text-accent",
        on && tone === "danger" && "bg-danger-soft text-danger",
      )}
    >
      {children}
    </button>
  );
}

function AltChips({ alts, onPick, className }: { alts: string[]; onPick: (text: string) => void; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {alts.map((a) => (
        <button
          key={a}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPick(a);
          }}
          className="min-h-8 rounded-lg border border-line-2 bg-surface px-2.5 text-left text-[13px] text-ink-2 hover:border-accent hover:text-ink"
        >
          {a}
        </button>
      ))}
    </div>
  );
}

function EditBox({ it, initial, onCommit, onCancel }: { it: Item; initial: string; onCommit: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <div className="pt-1 pr-1.5 pb-1.5 pl-[34px]" onClick={(e) => e.stopPropagation()}>
      <div className="flex gap-1.5">
        <input
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onCommit(text);
            if (e.key === "Escape") onCancel();
          }}
          maxLength={500}
          aria-label={`Replacement for ${it.text}`}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-line-2 bg-bg-elev px-3 text-[15px] outline-none transition-shadow focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent-soft"
        />
        <Button variant="primary" onClick={() => onCommit(text)} disabled={!text.trim()}>
          Use
        </Button>
      </div>
      {it.alts?.length ? <AltChips alts={it.alts} onPick={onCommit} className="mt-2" /> : null}
      <p className="mt-1.5 text-[12px] text-ink-3">Enter to use it, Esc to cancel.</p>
    </div>
  );
}

/** What changed in a finished review. Kept items are left out. */
export function ReviewSummary({ q }: { q: Question }) {
  const a = (q.answer ?? {}) as ReviewDraft;
  const touched = (q.items ?? []).filter((it) => a[it.k] !== true && a[it.k] !== undefined);
  if (!touched.length) return null;
  return (
    <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-surface px-3 py-2.5 text-[14px] leading-snug">
      {touched.map((it) => {
        const x = a[it.k];
        return (
          <li key={it.k} className="flex gap-2.5">
            <span className="tabular w-6 shrink-0 text-right text-[12px] leading-[20px] text-ink-3">{it.k}</span>
            {typeof x === "string" ? (
              <span className="min-w-0 break-words">
                <span className="font-medium text-ink">{x}</span> <span className="text-ink-3 line-through">{it.text}</span>
              </span>
            ) : (
              <span className="min-w-0 break-words">
                <span className="text-ink-3 line-through">{it.text}</span> <span className="text-[12px] font-medium text-danger">rejected</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
