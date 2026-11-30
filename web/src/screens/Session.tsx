import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Copy,
  CornerDownRight,
  GitBranch,
  HelpCircle,
  LayoutList,
  RectangleVertical,
  SkipForward,
  UserRoundCheck,
} from "lucide-react";
import { endpoints, keys, queryClient, type AnswerBody } from "../lib/api";
import { ago, cn, plural } from "../lib/format";
import { useHuman } from "../lib/store";
import type { ListDraft, Question, Session } from "../lib/types";
import { Button, Chip, Empty, ErrorNote, ModelChip, SizePip, Skeleton, btnClass, sizeLabel } from "../components/ui";
import { ChoiceInput, MultiInput, RankInput, ScaleInput, TextInput, YesNoInput } from "../answer/inputs";
import { MatrixInput } from "../answer/matrix";
import { DuelInput, ListInput, ListSummary } from "../answer/list";
import { SessionFiling } from "../components/FileSessionSheet";
import { initialDraft, isComplete, isList, toAnswer, type MatrixDraft } from "../answer/shared";

type Mode = "cards" | "list";

export function SessionScreen({ n }: { n: string }) {
  const sq = useQuery({ queryKey: keys.session(n), queryFn: () => endpoints.session(n) });
  const s = sq.data;
  const qs = useMemo(() => s?.questions ?? [], [s]);
  const openCount = qs.filter((q) => q.status === "open").length;
  const answered = qs.length - openCount;
  const allDone = qs.length > 0 && openCount === 0;

  const [idx, setIdx] = useState<number | null>(null);
  const [dir, setDir] = useState<1 | -1>(1);
  const [mode, setMode] = useState<Mode>("cards");
  const [showDone, setShowDone] = useState(true);

  // Start on the first open question once data arrives.
  useEffect(() => {
    if (idx === null && qs.length) {
      const first = qs.findIndex((q) => q.status === "open");
      setIdx(first < 0 ? 0 : first);
    }
  }, [qs, idx]);

  const cur = idx ?? 0;
  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= qs.length) return;
      setDir(to >= cur ? 1 : -1);
      setIdx(to);
      setMode("cards");
      setShowDone(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [qs.length, cur],
  );

  const onSaved = (saved: Question) => {
    const after = qs.map((q) => (q.id === saved.id ? saved : q));
    const i = after.findIndex((q) => q.id === saved.id);
    const next = after.findIndex((q, j) => j > i && q.status === "open");
    const wrap = after.findIndex((q) => q.status === "open");
    if (next >= 0) go(next);
    else if (wrap >= 0) go(wrap);
    else {
      setShowDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // Arrow keys step between cards when focus isn't in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select,[contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") go(cur + 1);
      if (e.key === "ArrowLeft") go(cur - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cur, go]);

  if (sq.isPending)
    return (
      <div className="px-safe mx-auto max-w-5xl space-y-3 pt-6 lg:px-10 lg:pt-10">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-9 w-3/4" />
        <Skeleton className="mt-6 h-[420px]" />
      </div>
    );
  if (sq.error || !s)
    return (
      <div className="px-safe mx-auto max-w-3xl pt-8 lg:px-10">
        {(sq.error as { status?: number })?.status === 404 ? (
          <Empty
            title={`No session S${n}`}
            body="It may have been opened on a different server."
            action={
              <Link href="/" className={btnClass("secondary")}>
                Back to the inbox
              </Link>
            }
          />
        ) : (
          <ErrorNote error={sq.error} onRetry={() => sq.refetch()} />
        )}
      </div>
    );

  const q = qs[cur];

  return (
    <div className="px-safe mx-auto max-w-5xl lg:px-10">
      <SessionHeader s={s} n={n} answered={answered} total={qs.length} />

      {allDone && showDone ? <DonePanel s={s} /> : null}

      {/* mobile: view toggle + stepper */}
      <div className="sticky top-[calc(52px+env(safe-area-inset-top))] z-20 -mx-4 mb-4 border-b border-line bg-bg/90 px-4 py-2.5 backdrop-blur-xl lg:hidden">
        <div className="flex items-center gap-3">
          <Stepper qs={qs} cur={cur} onGo={go} active={mode === "cards"} />
          <button
            onClick={() => setMode(mode === "cards" ? "list" : "cards")}
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-line-2 bg-surface text-ink-2"
            aria-label={mode === "cards" ? "Show all questions" : "Show one at a time"}
          >
            {mode === "cards" ? <LayoutList size={17} /> : <RectangleVertical size={17} />}
          </button>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[300px_1fr] lg:gap-8">
        <aside className={cn("lg:block", mode === "list" ? "block" : "hidden")}>
          <div className="lg:sticky lg:top-8">
            <Overview qs={qs} cur={cur} onGo={go} />
          </div>
        </aside>

        <div className={cn(mode === "cards" ? "block" : "hidden lg:block")}>
          <div className="mb-3 hidden items-center justify-between lg:flex">
            <Stepper qs={qs} cur={cur} onGo={go} active />
          </div>
          {q ? (
            <SwipeStage onPrev={() => go(cur - 1)} onNext={() => go(cur + 1)}>
              <div key={q.id} className={dir > 0 ? "slide-from-right" : "slide-from-left"}>
                <QuestionCard q={q} n={n} onSaved={onSaved} />
              </div>
            </SwipeStage>
          ) : null}
          <div className="mt-4 flex items-center justify-between">
            <Button variant="ghost" icon={<ChevronLeft size={17} />} onClick={() => go(cur - 1)} disabled={cur === 0}>
              Previous
            </Button>
            <span className="tabular text-[13px] text-ink-3">
              {cur + 1} of {qs.length}
            </span>
            <Button variant="ghost" onClick={() => go(cur + 1)} disabled={cur >= qs.length - 1}>
              Next <ChevronRight size={17} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- header ----------
function SessionHeader({ s, n, answered, total }: { s: Session; n: string; answered: number; total: number }) {
  const [open, setOpen] = useState(false);
  const pct = total ? (answered / total) * 100 : 0;
  return (
    <header className="pt-4 pb-5 lg:pt-10">
      <Link href="/" className="-ml-2 mb-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> Inbox
      </Link>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
        <span className="font-mono">{s.id}</span>
        <span aria-hidden>·</span>
        <span>opened {ago(s.created)}</span>
      </div>
      <h1 className="serif mt-1 text-[28px] leading-[1.12] font-medium tracking-[-0.02em] lg:text-[34px]">{s.title}</h1>
      <SessionFiling s={s} n={n} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <ModelChip model={s.by.model} client={s.by.client} />
        {s.counts.blocking ? (
          <Chip tone="warn">
            <CircleDashed size={12} strokeWidth={2.4} /> {s.counts.blocking} blocking
          </Chip>
        ) : null}
        <span className="tabular text-[12px] text-ink-3">
          {answered} of {total} answered
        </span>
      </div>
      <div className="mt-3 hidden h-1 overflow-hidden rounded-full bg-line-2 lg:block" aria-hidden>
        <div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out" style={{ width: `${pct}%`, background: pct === 100 ? "var(--ok)" : undefined }} />
      </div>

      {s.context ? (
        <div className="mt-4 rounded-2xl border border-line bg-surface-2/60">
          <button
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className="flex min-h-11 w-full items-center gap-2 px-4 pt-3 text-left text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase"
          >
            <span className="flex-1">Context from the agent</span>
            <ChevronDown size={16} className={cn("transition-transform duration-200", open && "rotate-180")} />
          </button>
          <div className="cursor-pointer px-4 pb-3.5" onClick={() => setOpen(!open)}>
            <p className={cn("text-[14px] leading-relaxed whitespace-pre-wrap text-ink-2", !open && "line-clamp-2")}>{s.context}</p>
          </div>
        </div>
      ) : null}
    </header>
  );
}

// ---------- stepper + overview ----------
function Stepper({ qs, cur, onGo, active }: { qs: Question[]; cur: number; onGo: (i: number) => void; active: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1" role="tablist" aria-label="Questions">
      {qs.map((q, i) => {
        const done = q.status !== "open";
        const here = active && i === cur;
        return (
          <button
            key={q.id}
            role="tab"
            aria-selected={here}
            aria-label={`Question ${i + 1}${done ? ", answered" : ""}${q.blocking && !done ? ", blocking" : ""}`}
            onClick={() => onGo(i)}
            className="group flex h-8 min-w-2 flex-1 items-center"
          >
            <span
              className={cn(
                "h-1.5 w-full rounded-full transition-[background-color,height] duration-200",
                here ? "h-2 bg-ink" : done ? "bg-accent/70" : q.blocking ? "bg-warn/60" : "bg-line-2 group-hover:bg-ink-3/50",
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

function statusLabel(q: Question) {
  if (q.status === "delegated") return "Left to the agent";
  if (q.status === "skipped") return "Skipped";
  return q.answer_text ?? "Answered";
}

function Overview({ qs, cur, onGo }: { qs: Question[]; cur: number; onGo: (i: number) => void }) {
  return (
    <ol className="overflow-hidden rounded-2xl border border-line bg-surface">
      {qs.map((q, i) => {
        const done = q.status !== "open";
        return (
          <li key={q.id} className={cn(i > 0 && "border-t border-line")}>
            <button
              onClick={() => onGo(i)}
              className={cn("flex min-h-14 w-full items-start gap-3 px-3.5 py-3 text-left transition-colors hover:bg-surface-2", i === cur && "bg-surface-2")}
              aria-current={i === cur ? "step" : undefined}
            >
              <span
                className={cn(
                  "tabular mt-px grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
                  done ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2 ring-1 ring-line-2",
                )}
              >
                {done ? <Check size={13} strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("line-clamp-2 text-[14px] leading-snug font-medium", done ? "text-ink-2" : "text-ink")}>{q.prompt}</span>
                {done ? (
                  <span className="mt-1 flex items-start gap-1 text-[12px] text-ink-3">
                    <CornerDownRight size={12} className="mt-0.5 shrink-0" />
                    <span className="line-clamp-1">{statusLabel(q)}</span>
                  </span>
                ) : q.blocking ? (
                  <span className="mt-1 inline-block text-[12px] font-medium text-warn">Blocking</span>
                ) : null}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ---------- swipe ----------
function SwipeStage({ children, onPrev, onNext }: { children: React.ReactNode; onPrev: () => void; onNext: () => void }) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  return (
    <div
      className="touch-pan-y"
      onPointerDown={(e) => {
        if (e.pointerType !== "touch") return;
        if ((e.target as HTMLElement).closest("[data-noswipe],input,textarea,select")) return;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        if (!s || s.id !== e.pointerId) return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) (dx < 0 ? onNext : onPrev)();
      }}
      onPointerCancel={() => (start.current = null)}
    >
      {children}
    </div>
  );
}

// ---------- the card ----------
function QuestionCard({ q, n, onSaved }: { q: Question; n: string; onSaved: (q: Question) => void }) {
  const human = useHuman();
  const [draft, setDraft] = useState<unknown>(() => initialDraft(q));
  const [note, setNote] = useState(q.note ?? "");
  const [editing, setEditing] = useState(q.status === "open");

  const m = useMutation({
    mutationFn: (body: AnswerBody) => endpoints.answer(q.id, body),
    onSuccess: (saved) => {
      queryClient.setQueryData<Session>(keys.session(n), (old) =>
        old ? { ...old, questions: old.questions?.map((x) => (x.id === saved.id ? saved : x)) } : old,
      );
      void queryClient.invalidateQueries({ queryKey: keys.session(n) });
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
      void queryClient.invalidateQueries({ queryKey: keys.stats });
      void queryClient.invalidateQueries({ queryKey: ["decisions"] });
      setEditing(false);
      onSaved(saved);
    },
  });

  const base = { note: note.trim() || undefined, by: human || undefined };
  const save = () => m.mutate({ ...base, answer: toAnswer(q, draft) });
  const delegate = () => m.mutate({ ...base, delegate: true });
  const skip = () => m.mutate({ ...base, skip: true });
  const ready = isComplete(q, draft);

  return (
    <article className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-7" aria-labelledby={`q-${q.id}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[12px] text-ink-3">{q.id}</span>
        {q.blocking ? (
          <Chip tone="warn">
            <CircleDashed size={12} strokeWidth={2.4} /> Blocking
          </Chip>
        ) : null}
        <Chip>
          <SizePip size={q.size} />
          {sizeLabel(q.size)}
        </Chip>
        <Chip>{KIND_LABEL[q.kind] ?? q.kind}</Chip>
      </div>

      <h2 id={`q-${q.id}`} className="serif mt-3 text-[23px] leading-[1.22] font-medium tracking-[-0.01em] text-ink sm:text-[26px]">
        {q.prompt}
      </h2>

      {q.why || q.impact ? (
        <dl className="mt-4 space-y-2.5 text-[14px] leading-relaxed">
          {q.why ? (
            <div className="flex gap-2.5">
              <dt className="mt-0.5 shrink-0 text-ink-3">
                <HelpCircle size={16} aria-hidden />
                <span className="sr-only">Why I'm asking</span>
              </dt>
              <dd className="text-ink-2">
                <span className="font-semibold text-ink">Why I'm asking. </span>
                {q.why}
              </dd>
            </div>
          ) : null}
          {q.impact ? (
            <div className="flex gap-2.5">
              <dt className="mt-0.5 shrink-0 text-ink-3">
                <GitBranch size={16} aria-hidden />
                <span className="sr-only">What this changes</span>
              </dt>
              <dd className="text-ink-2">
                <span className="font-semibold text-ink">What this changes. </span>
                {q.impact}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      <div className="mt-6">
        {editing ? (
          <AnswerInput q={q} value={draft} onChange={setDraft} />
        ) : (
          <SavedAnswer q={q} onChange={() => setEditing(true)} />
        )}
      </div>

      {editing ? (
        <>
          <label className="mt-5 block">
            <span className="mb-1.5 block px-1 text-[13px] font-medium text-ink-2">Note for the agent (optional)</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Anything it should know. Dictation works here."
              className="block min-h-[76px] w-full resize-y rounded-2xl border border-line-2 bg-bg-elev px-4 py-3 leading-relaxed outline-none transition-shadow placeholder:text-ink-3 focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent-soft"
              data-noswipe
            />
          </label>

          {m.error ? (
            <div className="mt-4">
              <ErrorNote error={m.error} />
            </div>
          ) : null}

          <div className="mt-5 space-y-2.5">
            <Button variant="primary" size="lg" className="w-full" onClick={save} disabled={!ready || m.isPending}>
              {m.isPending && m.variables?.answer !== undefined ? "Saving" : q.status === "answered" ? "Update answer" : "Save answer"}
              {!m.isPending ? <ArrowRight size={17} /> : null}
            </Button>
            <div className="grid grid-cols-2 gap-2.5">
              <Button onClick={delegate} disabled={m.isPending} icon={<UserRoundCheck size={16} />}>
                You decide
              </Button>
              <Button onClick={skip} disabled={m.isPending} icon={<SkipForward size={16} />}>
                Skip
              </Button>
            </div>
            {q.status !== "open" ? (
              <button onClick={() => setEditing(false)} className="mx-auto block min-h-10 rounded-lg px-3 text-[13px] font-medium text-ink-3 hover:text-ink">
                Keep my earlier answer
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </article>
  );
}

const KIND_LABEL: Record<string, string> = {
  choice: "Pick one",
  multi: "Pick any",
  rank: "Rank",
  yesno: "Yes or no",
  scale: "Scale",
  text: "Free text",
  matrix: "Weigh options",
  review: "Review a list",
  bucket: "Sort into buckets",
  rate: "Rate each",
  shortlist: "Shortlist",
  duel: "Head to head",
};

function AnswerInput({ q, value, onChange }: { q: Question; value: unknown; onChange: (v: unknown) => void }) {
  switch (q.kind) {
    case "choice":
      return <ChoiceInput q={q} value={value as string | undefined} onChange={onChange} />;
    case "multi":
      return <MultiInput q={q} value={value as string[]} onChange={onChange} />;
    case "rank":
      return <RankInput q={q} value={value as string[]} onChange={onChange} />;
    case "yesno":
      return <YesNoInput q={q} value={value as boolean | undefined} onChange={onChange} />;
    case "scale":
      return <ScaleInput q={q} value={value as number | undefined} onChange={onChange} />;
    case "matrix":
      return <MatrixInput q={q} value={value as MatrixDraft} onChange={onChange} />;
    case "review":
    case "bucket":
    case "rate":
    case "shortlist":
      return <ListInput q={q} value={value as ListDraft} onChange={onChange} />;
    case "duel":
      return <DuelInput q={q} value={value as ListDraft} onChange={onChange} />;
    default:
      return <TextInput q={q} value={value as string} onChange={onChange} />;
  }
}

function SavedAnswer({ q, onChange }: { q: Question; onChange: () => void }) {
  const label = q.status === "delegated" ? "You left this to the agent" : q.status === "skipped" ? "You skipped this" : "Your answer";
  return (
    <div className="fade-in rounded-2xl border border-line bg-bg-elev p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">{label}</span>
        <span className="text-[12px] text-ink-3">
          {q.answered_by ? `${q.answered_by} · ` : ""}
          {ago(q.answered_at)}
        </span>
      </div>
      {q.status === "answered" ? (
        <p className="mt-2 text-[17px] leading-snug font-medium text-ink">
          <span className="marker marker-sweep">{q.answer_text}</span>
        </p>
      ) : null}
      {q.status === "answered" && isList(q) ? <ListSummary q={q} /> : null}
      {q.note ? <p className="mt-2 text-[14px] leading-relaxed whitespace-pre-wrap text-ink-2">{q.note}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onChange}>
          Change answer
        </Button>
        {q.decision ? (
          <Link href={`/d/${q.decision.slice(1)}`} className={btnClass("ghost", "sm")}>
            Logged as {q.decision} <ArrowRight size={14} />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

// ---------- done ----------
function DonePanel({ s }: { s: Session }) {
  const line = `weighin answers ${s.id}`;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(line);
    } catch {
      const t = document.createElement("textarea");
      t.value = line;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  return (
    <section className="fade-in mb-6 overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-7" aria-live="polite">
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ok-soft text-ok">
          <Check size={22} strokeWidth={2.6} />
        </span>
        <div className="min-w-0">
          <h2 className="serif text-[24px] leading-tight font-medium">
            <span className="marker marker-sweep">All {plural(s.counts.total, "question")} answered.</span>
          </h2>
          <p className="mt-1.5 text-[14px] text-ink-2">The agent picks these up the next time it checks in. To hurry it along, paste this into its chat:</p>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-2 rounded-2xl border border-line-2 bg-bg-elev p-1.5 pl-4">
        <code className="min-w-0 flex-1 truncate font-mono text-[14px] text-ink">
          <span className="text-ink-3">Tell your agent: </span>
          {line}
        </code>
        <Button size="md" variant={copied ? "secondary" : "primary"} onClick={copy} icon={copied ? <Check size={16} /> : <Copy size={16} />} aria-live="polite">
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </section>
  );
}
