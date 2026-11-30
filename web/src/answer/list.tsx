// List questions: one question, many items, one small call per item.
// ListInput covers review, bucket, rate, and shortlist. DuelInput is the head to head.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, CheckCheck, Pencil, RotateCcw, Undo2, X } from "lucide-react";
import { endpoints, keys, queryClient } from "../lib/api";
import { cn } from "../lib/format";
import type { Item, ListDraft, Question, Session, Verdict } from "../lib/types";
import { Button } from "../components/ui";
import { duelMax, duelState } from "./duel";
import { itemKeys, listCounts, scaleOf, type InputProps } from "./shared";

const isReject = (x: Verdict | undefined) => x === false || (typeof x === "object" && x !== null);
const rejectWhy = (x: Verdict | undefined) => (typeof x === "object" && x !== null ? x.reject : "");

/**
 * Saves list progress in the background so a long list survives a closed tab.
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

function SaveWarning({ failed }: { failed: boolean }) {
  return failed ? <p className="mt-2 px-1 text-[12px] text-warn">Progress isn't saving right now. It will retry with your next change.</p> : null;
}

function ProgressBar({ value, total, done }: { value: number; total: number; done: boolean }) {
  return (
    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line-2" aria-hidden>
      <div
        className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
        style={{ width: `${total ? Math.min(100, (value / total) * 100) : 0}%`, background: done ? "var(--ok)" : undefined }}
      />
    </div>
  );
}

const DONE_WORD: Record<string, string> = { review: "reviewed", bucket: "sorted", rate: "rated" };

export function ListInput({ q, value, onChange }: InputProps<ListDraft>) {
  const items = q.items ?? [];
  const v = value ?? {};
  const kind = q.kind;
  const options = q.options ?? [];
  const scale = scaleOf(q);
  const counts = listCounts(q, v);
  const full = kind === "shortlist" && !!q.pick && counts.done >= q.pick;
  const [cursor, setCursor] = useState<string | undefined>(() => (items.find((it) => v[it.k] === undefined) ?? items[0])?.k);
  const [editing, setEditing] = useState<string | undefined>();
  const [noting, setNoting] = useState<string | undefined>();
  const [hideDone, setHideDone] = useState(false);
  const { queue, failed } = useDraftSaver(q);
  const rows = useRef(new Map<string, HTMLLIElement>());

  const visible = hideDone ? items.filter((it) => v[it.k] === undefined || it.k === editing || it.k === noting) : items;

  const focusRow = (k: string | undefined) => {
    setCursor(k);
    if (k) window.requestAnimationFrame(() => rows.current.get(k)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  /** Next item without an answer after k, wrapping around. Stays put when everything is done. */
  const nextOpen = (k: string, draft: ListDraft) => {
    const i = items.findIndex((it) => it.k === k);
    for (let n = 1; n <= items.length; n++) {
      const it = items[(i + n) % items.length];
      if (draft[it.k] === undefined) return it.k;
    }
    return k;
  };

  const put = (k: string, verdict: Verdict | null) => {
    const next = { ...v };
    if (verdict === null) delete next[k];
    else next[k] = verdict;
    onChange(next);
    queue({ [k]: verdict });
    return next;
  };

  /** Answer one item and move on to the next open one. */
  const decide = (k: string, verdict: Verdict | null) => {
    const next = put(k, verdict);
    setEditing(undefined);
    setNoting(undefined);
    focusRow(verdict === null ? k : nextOpen(k, next));
  };

  // Giving an item the answer it already has takes the answer back.
  const toggle = (k: string, verdict: Verdict) => decide(k, (verdict === false ? isReject(v[k]) : v[k] === verdict) ? null : verdict);

  const pick = (k: string) => {
    setCursor(k);
    if (v[k]) put(k, null);
    else if (!full) put(k, true);
  };

  const commitEdit = (it: Item, text: string) => {
    const t = text.trim();
    if (!t) return setEditing(undefined);
    decide(it.k, t === it.text ? true : t);
  };

  const saveWhy = (k: string, why: string, advance: boolean) => {
    const t = why.trim();
    if (t !== rejectWhy(v[k])) put(k, t ? { reject: t } : false);
    setNoting(undefined);
    if (advance) focusRow(nextOpen(k, v));
  };

  // What "finish the rest" means: keep as written for a review, the agent's pick for buckets and ratings.
  const restOf = (it: Item): Verdict | undefined => {
    if (v[it.k] !== undefined) return undefined;
    if (kind === "review") return true;
    if (kind === "bucket") return options.some((o) => o.k === it.rec) ? it.rec : undefined;
    if (kind === "rate" && it.rec !== undefined && it.rec !== "") {
      const n = Number(it.rec);
      return Number.isFinite(n) && n >= scale.min && n <= scale.max ? n : undefined;
    }
    return undefined;
  };
  const rest = items.filter((it) => restOf(it) !== undefined);
  const finishRest = () => {
    const patch: Record<string, Verdict> = {};
    for (const it of rest) patch[it.k] = restOf(it)!;
    onChange({ ...v, ...patch });
    queue(patch);
  };

  // Keyboard. Handlers read the latest state through a ref.
  const act = useRef({ toggle, put, pick, focusRow, setEditing, setNoting, cursor, visible, v });
  act.current = { toggle, put, pick, focusRow, setEditing, setNoting, cursor, visible, v };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select,[contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const a = act.current;
      const key = e.key.toLowerCase();
      const k = a.cursor;
      if (key === "arrowdown" || key === "arrowup") {
        const i = a.visible.findIndex((it) => it.k === k);
        const to = a.visible[Math.max(0, Math.min(a.visible.length - 1, i + (key === "arrowdown" ? 1 : -1)))];
        if (to) a.focusRow(to.k);
      } else if (!k) return;
      else if (kind === "review" && key === "y") a.toggle(k, true);
      else if (kind === "review" && key === "e") a.setEditing(k);
      else if (kind === "review" && key === "n") {
        // Rejecting stops on the item so the reason can be typed; Enter moves on.
        if (isReject(a.v[k])) a.toggle(k, false);
        else {
          a.put(k, false);
          a.setNoting(k);
        }
      } else if (kind === "shortlist" && key === "y") a.pick(k);
      else if (kind === "bucket" && options.some((o) => o.k.toLowerCase() === key)) a.toggle(k, options.find((o) => o.k.toLowerCase() === key)!.k);
      else if (kind === "rate" && /^\d$/.test(key) && Number(key) >= scale.min && Number(key) <= scale.max) a.toggle(k, Number(key));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // The question never changes under a mounted input, so its kind, options, and scale are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hint =
    kind === "review"
      ? "Keys: Y keep, E edit, N reject, arrows to move."
      : kind === "bucket"
        ? `Keys: ${options.map((o) => o.k).join(", ")} to sort, arrows to move.`
        : kind === "rate"
          ? "Keys: a number to rate, arrows to move."
          : "Keys: Y to pick, arrows to move.";

  const breakdown =
    kind === "review"
      ? [counts.kept ? `${counts.kept} kept` : "", counts.changed ? `${counts.changed} changed` : "", counts.rejected ? `${counts.rejected} rejected` : ""].filter(Boolean).join(", ")
      : "";

  return (
    <div data-noswipe>
      <div className="mb-3">
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="tabular text-[13px] text-ink-2">
            <span className="font-semibold text-ink">{counts.done}</span>
            {kind === "shortlist" ? ` picked${q.pick ? `, up to ${q.pick}` : ""}` : ` of ${counts.total} ${DONE_WORD[kind]}`}
            {breakdown ? <span className="text-ink-3"> · {breakdown}</span> : null}
          </p>
          {kind !== "shortlist" && counts.done && counts.left ? (
            <button
              type="button"
              onClick={() => setHideDone(!hideDone)}
              aria-pressed={hideDone}
              className="min-h-9 shrink-0 rounded-lg px-2 text-[13px] font-medium text-ink-2 hover:text-ink"
            >
              {hideDone ? "Show all" : "Hide finished"}
            </button>
          ) : null}
        </div>
        {kind !== "shortlist" || q.pick ? (
          <ProgressBar value={counts.done} total={kind === "shortlist" ? q.pick! : counts.total} done={kind === "shortlist" ? full : !counts.left} />
        ) : null}
        <p className="mt-2 hidden px-1 text-[12px] text-ink-3 lg:block">{hint}</p>
        <SaveWarning failed={failed} />
      </div>

      <ol className="space-y-1.5">
        {visible.map((it) => {
          const x = v[it.k];
          const active = cursor === it.k;
          const changed = kind === "review" && typeof x === "string";
          const rejected = kind === "review" && isReject(x);
          const picked = kind === "shortlist" && x === true;
          return (
            <li
              key={it.k}
              ref={(el) => {
                if (el) rows.current.set(it.k, el);
                else rows.current.delete(it.k);
              }}
              onClick={() => (kind === "shortlist" ? pick(it.k) : setCursor(it.k))}
              aria-current={active || undefined}
              className={cn(
                "scroll-mt-32 scroll-mb-28 rounded-2xl border bg-surface py-1.5 pr-1.5 pl-3 transition-[border-color,box-shadow,background-color,opacity] duration-150",
                active ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]" : picked ? "border-accent" : "border-line-2",
                x !== undefined && !active && !picked && "bg-bg-elev",
                kind === "shortlist" && "cursor-pointer",
                kind === "shortlist" && full && !picked && "opacity-50",
              )}
            >
              <div className="flex flex-wrap items-center gap-x-2.5">
                <span className="tabular min-w-6 shrink-0 text-right text-[12px] text-ink-3">{it.k}</span>
                <div className="min-w-[45%] flex-1 py-1.5">
                  {changed ? (
                    <>
                      <p className="text-[15px] leading-snug font-medium break-words text-ink">{x}</p>
                      <p className="mt-0.5 text-[13px] leading-snug break-words text-ink-3 line-through">{it.text}</p>
                    </>
                  ) : (
                    <p className={cn("text-[15px] leading-snug font-medium break-words", rejected ? "text-ink-3 line-through" : "text-ink")}>{it.text}</p>
                  )}
                  {it.note ? <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{it.note}</p> : null}
                </div>

                {kind === "review" ? (
                  <div className="flex shrink-0 gap-0.5">
                    <IconToggle label={`Keep ${it.text}`} on={x === true} tone="ok" onClick={() => toggle(it.k, true)}>
                      <Check size={18} strokeWidth={2.6} />
                    </IconToggle>
                    <IconToggle
                      label={`Edit ${it.text}`}
                      on={changed || editing === it.k}
                      tone="accent"
                      onClick={() => {
                        setCursor(it.k);
                        setEditing(editing === it.k ? undefined : it.k);
                      }}
                    >
                      <Pencil size={16} />
                    </IconToggle>
                    <IconToggle label={`Reject ${it.text}`} on={rejected} tone="danger" onClick={() => toggle(it.k, false)}>
                      <X size={18} strokeWidth={2.6} />
                    </IconToggle>
                  </div>
                ) : kind === "bucket" ? (
                  <div className="flex shrink-0 flex-wrap gap-1 py-1" role="radiogroup" aria-label={`Bucket for ${it.text}`}>
                    {options.map((o) => (
                      <Pill key={o.k} on={x === o.k} rec={it.rec === o.k} onClick={() => toggle(it.k, o.k)}>
                        <span className="mr-1.5 text-[11px] opacity-60">{o.k}</span>
                        {o.label}
                      </Pill>
                    ))}
                  </div>
                ) : kind === "rate" ? (
                  <div className="flex shrink-0 flex-wrap gap-1 py-1" role="radiogroup" aria-label={`Rating for ${it.text}`}>
                    {Array.from({ length: Math.max(0, Math.min(11, scale.max - scale.min + 1)) }, (_, i) => scale.min + i).map((n) => (
                      <Pill key={n} square on={x === n} rec={it.rec !== undefined && Number(it.rec) === n} onClick={() => toggle(it.k, n)}>
                        {n}
                      </Pill>
                    ))}
                  </div>
                ) : (
                  <span
                    role="checkbox"
                    aria-checked={picked}
                    aria-label={`Pick ${it.text}`}
                    className={cn("mr-2.5 grid size-6 shrink-0 place-items-center rounded-md", picked ? "bg-accent text-accent-ink" : "bg-surface-2 ring-1 ring-line-2")}
                  >
                    {picked ? <Check size={14} strokeWidth={3} /> : null}
                  </span>
                )}
              </div>

              {kind !== "review" ? null : editing === it.k ? (
                <EditBox it={it} initial={changed ? (x as string) : it.text} onCommit={(text) => commitEdit(it, text)} onCancel={() => setEditing(undefined)} />
              ) : rejected ? (
                <WhyBox key={rejectWhy(x)} it={it} initial={rejectWhy(x)} focus={noting === it.k} onSave={(why, advance) => saveWhy(it.k, why, advance)} />
              ) : it.alts?.length && x === undefined ? (
                <AltChips alts={it.alts} onPick={(text) => commitEdit(it, text)} className="pb-1.5 pl-[34px]" />
              ) : null}
            </li>
          );
        })}
      </ol>

      {rest.length ? (
        <Button className="mt-3 w-full" onClick={finishRest} icon={<CheckCheck size={16} />}>
          {kind !== "review"
            ? `Use the agent's pick for ${counts.done ? "the other " : ""}${rest.length}`
            : counts.done
              ? `Keep the other ${rest.length}`
              : `Keep all ${rest.length}`}
        </Button>
      ) : null}
    </div>
  );
}

function IconToggle({ label, on, tone, onClick, children }: { label: string; on: boolean; tone: "ok" | "accent" | "danger"; onClick: () => void; children: ReactNode }) {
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

/** A bucket or a score. The agent's own pick gets a dashed outline until the human answers. */
function Pill({ on, rec, square, onClick, children }: { on: boolean; rec?: boolean; square?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      title={rec ? "Agent's pick" : undefined}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "tabular min-h-10 rounded-xl border text-[13px] font-semibold transition-[background-color,border-color,color] duration-150",
        square ? "min-w-10 px-1" : "px-3",
        on ? "border-accent bg-accent text-accent-ink" : rec ? "border-dashed border-ink-3 bg-hl-soft text-ink" : "border-line-2 bg-surface text-ink-2 hover:border-ink-3/40",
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

const fieldClass =
  "min-w-0 flex-1 rounded-xl border border-line-2 bg-bg-elev px-3 outline-none transition-shadow placeholder:text-ink-3 focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent-soft";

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
          className={cn(fieldClass, "min-h-11 text-[15px]")}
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

/** Optional reason on a rejected item. Saved when the field loses focus; Enter also moves to the next item. */
function WhyBox({ it, initial, focus, onSave }: { it: Item; initial: string; focus: boolean; onSave: (why: string, advance: boolean) => void }) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const entered = useRef(false);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <div className="pr-1.5 pb-1.5 pl-[34px]" onClick={(e) => e.stopPropagation()}>
      <input
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            entered.current = true;
            onSave(text, true);
          }
          if (e.key === "Escape") ref.current?.blur();
        }}
        onBlur={() => {
          if (!entered.current) onSave(text, false);
          entered.current = false;
        }}
        maxLength={300}
        placeholder="Why not? (optional)"
        aria-label={`Why reject ${it.text}`}
        className={cn(fieldClass, "block min-h-9 w-full text-[13px]")}
      />
    </div>
  );
}

// ---------- head to head ----------
export function DuelInput({ q, value, onChange }: InputProps<ListDraft>) {
  const items = q.items ?? [];
  const byKey = new Map(items.map((it) => [it.k, it]));
  const wins = value ?? {};
  const state = duelState(itemKeys(q), wins);
  const asked = Object.keys(wins).length;
  const max = duelMax(items.length);
  const { queue, failed } = useDraftSaver(q);

  const choose = (winner: string, loser: string) => {
    const key = `${winner}>${loser}`;
    onChange({ ...wins, [key]: true });
    queue({ [key]: true });
  };
  // Picks are stored in the order they were made, so the last key is the last pick.
  const undo = () => {
    const last = Object.keys(wins).at(-1);
    if (!last) return;
    const next = { ...wins };
    delete next[last];
    onChange(next);
    queue({ [last]: null });
  };
  const restart = () => {
    queue(Object.fromEntries(Object.keys(wins).map((k) => [k, null])));
    onChange({});
  };

  const act = useRef({ choose, undo, pair: state.pair });
  act.current = { choose, undo, pair: state.pair };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select,[contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const { pair, choose, undo } = act.current;
      if (pair && e.key === "1") choose(pair[0], pair[1]);
      else if (pair && e.key === "2") choose(pair[1], pair[0]);
      else if (e.key.toLowerCase() === "u") undo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tools = (
    <div className="mt-3 flex items-center justify-between gap-2">
      <Button size="sm" variant="ghost" onClick={undo} disabled={!asked} icon={<Undo2 size={15} />}>
        Undo last pick
      </Button>
      {state.order ? (
        <Button size="sm" variant="ghost" onClick={restart} icon={<RotateCcw size={15} />}>
          Start over
        </Button>
      ) : null}
    </div>
  );

  if (state.order)
    return (
      <div data-noswipe>
        <p className="mb-2.5 px-1 text-[13px] text-ink-2">Your order, best first, from {asked} picks.</p>
        <ol className="overflow-hidden rounded-2xl border border-line-2 bg-surface">
          {state.order.map((k, i) => (
            <li key={k} className={cn("flex items-start gap-3 px-3.5 py-2.5", i > 0 && "border-t border-line")}>
              <span className={cn("tabular w-6 shrink-0 text-center text-[15px] font-semibold", i === 0 ? "text-accent" : "text-ink-3")}>{i + 1}</span>
              <span className={cn("min-w-0 flex-1 text-[15px] leading-snug break-words", i === 0 ? "font-semibold text-ink" : "font-medium text-ink-2")}>{byKey.get(k)?.text}</span>
            </li>
          ))}
        </ol>
        {tools}
        <SaveWarning failed={failed} />
      </div>
    );

  const [a, b] = state.pair!;
  const side = (k: string, other: string, n: number) => {
    const it = byKey.get(k)!;
    return (
      <button
        type="button"
        onClick={() => choose(k, other)}
        className="relative flex min-h-[132px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-line-2 bg-surface px-4 py-5 text-center transition-[border-color,box-shadow] duration-150 hover:border-accent hover:shadow-[0_0_0_3px_var(--accent-soft)] active:scale-[0.99]"
      >
        <span className="text-[17px] leading-snug font-semibold break-words text-ink">{it.text}</span>
        {it.note ? <span className="text-[12px] leading-snug text-ink-3">{it.note}</span> : null}
        <span className="tabular absolute top-2 left-3 hidden text-[11px] font-semibold text-ink-3 lg:block">{n}</span>
      </button>
    );
  };
  return (
    <div data-noswipe>
      <div className="mb-3 px-1">
        <p className="tabular text-[13px] text-ink-2">
          Pick the better one. <span className="text-ink-3">Comparison {asked + 1} of at most {max}.</span>
        </p>
        <ProgressBar value={asked} total={max} done={false} />
        <p className="mt-2 hidden text-[12px] text-ink-3 lg:block">Keys: 1 or 2 to pick, U to undo.</p>
      </div>
      {/* Keyed by the pair so the two cards never keep hover or focus from the last round. */}
      <div key={`${a}|${b}`} className="fade-in grid grid-cols-2 gap-2.5">
        {side(a, b, 1)}
        {side(b, a, 2)}
      </div>
      {tools}
      <SaveWarning failed={failed} />
    </div>
  );
}

// ---------- saved answer ----------
/** The detail under a finished list answer. A review shows only what changed. */
export function ListSummary({ q }: { q: Question }) {
  const a = (q.answer && !Array.isArray(q.answer) ? q.answer : {}) as ListDraft;
  const items = q.items ?? [];
  const box = "mt-3 max-h-72 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-surface px-3 py-2.5 text-[14px] leading-snug";

  if (q.kind === "review") {
    const touched = items.filter((it) => a[it.k] !== true && a[it.k] !== undefined);
    if (!touched.length) return null;
    return (
      <ul className={box}>
        {touched.map((it) => {
          const x = a[it.k];
          return (
            <li key={it.k} className="flex gap-2.5">
              <span className="tabular min-w-6 shrink-0 text-right text-[12px] leading-[20px] text-ink-3">{it.k}</span>
              {typeof x === "string" ? (
                <span className="min-w-0 break-words">
                  <span className="font-medium text-ink">{x}</span> <span className="text-ink-3 line-through">{it.text}</span>
                </span>
              ) : (
                <span className="min-w-0 break-words">
                  <span className="text-ink-3 line-through">{it.text}</span> <span className="text-[12px] font-medium text-danger">rejected</span>
                  {rejectWhy(x) ? <span className="text-ink-2"> · {rejectWhy(x)}</span> : null}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  const groups: { title: string; items: Item[] }[] =
    q.kind === "bucket"
      ? (q.options ?? []).map((o) => ({ title: o.label, items: items.filter((it) => a[it.k] === o.k) }))
      : q.kind === "rate"
        ? [...new Set(items.map((it) => a[it.k]).filter((x): x is number => typeof x === "number"))]
            .sort((x, y) => y - x)
            .map((n) => ({ title: String(n), items: items.filter((it) => a[it.k] === n) }))
        : [];
  const shown = groups.filter((g) => g.items.length);
  if (!shown.length) return null;
  return (
    <ul className={box}>
      {shown.map((g) => (
        <li key={g.title} className="break-words">
          <span className="font-semibold text-ink">{g.title}</span> <span className="tabular text-[12px] text-ink-3">{g.items.length}</span>
          <span className="text-ink-2"> · {g.items.map((it) => it.text).join(", ")}</span>
        </li>
      ))}
    </ul>
  );
}
