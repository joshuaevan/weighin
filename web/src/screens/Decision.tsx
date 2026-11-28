import { Fragment, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CircleHelp,
  FlaskConical,
  Lightbulb,
  MessageSquareText,
  RotateCcw,
  Shuffle,
  Split,
  TriangleAlert,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { endpoints, keys, queryClient, type DecisionPatch } from "../lib/api";
import { FiledUnder } from "../components/FiledUnder";
import { ago, clientName, cn, dateTime, modelName } from "../lib/format";
import { SIZES, type Decision, type DecisionDetail, type Size, type TrailKind, type TrailStep } from "../lib/types";
import { Avatar, Button, Empty, ErrorNote, OriginBadge, Segmented, SizePip, Skeleton, btnClass, sizeLabel } from "../components/ui";

const KIND: Record<TrailKind, { label: string; icon: LucideIcon }> = {
  context: { label: "Context", icon: BookOpen },
  option: { label: "Option", icon: Split },
  question: { label: "Question", icon: CircleHelp },
  answer: { label: "Answer", icon: MessageSquareText },
  insight: { label: "Insight", icon: Lightbulb },
  concern: { label: "Concern", icon: TriangleAlert },
  evidence: { label: "Evidence", icon: FlaskConical },
  pivot: { label: "Pivot", icon: Shuffle },
};

export function DecisionScreen({ n }: { n: string }) {
  const dq = useQuery({ queryKey: keys.decision(n), queryFn: () => endpoints.decision(n) });
  const d = dq.data;

  const patch = useMutation({
    mutationFn: (body: DecisionPatch) => endpoints.patchDecision(`D${n}`, body),
    onSuccess: (updated) => {
      queryClient.setQueryData<DecisionDetail>(keys.decision(n), (old) => (old ? { ...old, ...updated } : old));
      void queryClient.invalidateQueries({ queryKey: keys.decision(n) });
      void queryClient.invalidateQueries({ queryKey: ["decisions"] });
      void queryClient.invalidateQueries({ queryKey: keys.stats });
      void queryClient.invalidateQueries({ queryKey: keys.taxonomy });
    },
  });

  if (dq.isPending)
    return (
      <div className="px-safe mx-auto max-w-3xl space-y-3 pt-6 lg:px-10 lg:pt-10">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-10 w-4/5" />
        <Skeleton className="mt-4 h-24" />
        <Skeleton className="mt-4 h-64" />
      </div>
    );
  if (dq.error || !d)
    return (
      <div className="px-safe mx-auto max-w-3xl pt-8 lg:px-10">
        {(dq.error as { status?: number })?.status === 404 ? (
          <Empty
            title={`No decision D${n}`}
            body="The number may be off, or it lives on another server."
            action={
              <Link href="/d" className={btnClass("secondary")}>
                Back to the log
              </Link>
            }
          />
        ) : (
          <ErrorNote error={dq.error} onRetry={() => dq.refetch()} />
        )}
      </div>
    );

  const tentative = (d.origin === "auto" || d.origin === "compaction") && !d.confirmed;
  const trail = d.trail ?? [];

  return (
    <article className="px-safe mx-auto max-w-3xl pt-4 lg:px-10 lg:pt-10">
      <Link href="/d" className="-ml-2 mb-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> Decisions
      </Link>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
        <span className="font-mono">{d.id}</span>
        {d.project ? (
          <>
            <span aria-hidden>·</span>
            <span className="font-medium text-ink-2">{d.project}</span>
          </>
        ) : null}
        <span aria-hidden>·</span>
        <time dateTime={d.created}>{dateTime(d.created)}</time>
      </div>

      <h1 className={cn("serif mt-1.5 text-[30px] leading-[1.12] font-medium tracking-[-0.02em] lg:text-[40px]", d.status !== "active" && "text-ink-2")}>{d.title}</h1>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <OriginBadge origin={d.origin} confirmed={d.confirmed} />
        <SizePip size={d.size} withLabel />
        {d.status !== "active" ? (
          <span className="inline-flex h-[22px] items-center rounded-md bg-surface-2 px-1.5 text-[11px] font-semibold tracking-wide text-ink-2 uppercase">{d.status}</span>
        ) : null}
        {d.confirmed ? (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-ok">
            <Check size={13} strokeWidth={2.8} /> Confirmed
          </span>
        ) : (
          <span className="text-[12px] font-medium text-ink-3">Not confirmed</span>
        )}
      </div>

      {/* the choice */}
      <section className={cn("mt-6 rounded-3xl border bg-surface p-5 shadow-card sm:p-6", tentative ? "border-dashed border-line-2" : "border-line")}>
        <div className="text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">Chose</div>
        <p className="mt-1.5 text-[18px] leading-snug font-semibold whitespace-pre-wrap text-ink sm:text-[19px]">{d.choice}</p>
        {d.why ? (
          <>
            <div className="mt-5 text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">Because</div>
            <p className="mt-1.5 text-[15px] leading-relaxed whitespace-pre-wrap text-ink-2">{d.why}</p>
          </>
        ) : null}
        {tentative ? (
          <p className="mt-5 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px] text-ink-2">
            An agent saved this {d.origin === "compaction" ? "while compacting its context" : "on its own"}. Confirm it if it matches what you meant.
          </p>
        ) : null}
        <Actions d={d} busy={patch.isPending} onPatch={(b) => patch.mutate(b)} />
        {patch.error ? (
          <div className="mt-3">
            <ErrorNote error={patch.error} />
          </div>
        ) : null}
      </section>

      <FiledUnder d={d} busy={patch.isPending} onPatch={(b) => patch.mutate(b)} />

      {d.chain.length > 1 ? <Lineage chain={d.chain} current={d.id} /> : null}

      {/* how we got here */}
      <section className="mt-10">
        <h2 className="serif text-[24px] font-medium tracking-[-0.01em]">How we got here</h2>
        {trail.length ? (
          <ol className="relative mt-5">
            {trail.map((step, i) => (
              <TrailItem key={i} step={step} last={i === trail.length - 1} />
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-[14px] text-ink-3">No trail was recorded for this one. Only the outcome made it into the log.</p>
        )}
      </section>

      {d.alts?.length ? (
        <section className="mt-10">
          <h2 className="serif text-[24px] font-medium tracking-[-0.01em]">Ruled out</h2>
          <ul className="mt-4 overflow-hidden rounded-2xl border border-line bg-surface">
            {d.alts.map((a, i) => (
              <li key={i} className={cn("flex gap-3 px-4 py-3.5", i > 0 && "border-t border-line")}>
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-3">
                  <X size={13} strokeWidth={2.6} />
                </span>
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-ink-2">{a.label}</div>
                  {a.why_not ? <p className="mt-0.5 text-[14px] leading-relaxed text-ink-3">{a.why_not}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-10">
        <h2 className="text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">Details</h2>
        <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-surface">
        <dl className="-mt-px grid grid-cols-1 sm:grid-cols-2">
          <Detail label="Human">
            {d.by.human ? (
              <span className="inline-flex items-center gap-2">
                <Avatar name={d.by.human} size={22} />
                {d.by.human}
              </span>
            ) : (
              "None recorded"
            )}
          </Detail>
          <Detail label="Model">{d.by.model ? <span title={d.by.model}>{modelName(d.by.model)}</span> : "None recorded"}</Detail>
          <Detail label="Client">{d.by.client ? clientName(d.by.client) : "None recorded"}</Detail>
          <Detail label="Origin">{ORIGIN_TEXT[d.origin] ?? d.origin}</Detail>
          {d.session ? (
            <Detail label="Session">
              <Link href={`/s/${d.session.slice(1)}`} className="font-medium text-accent hover:underline">
                {d.question ?? d.session}
              </Link>
            </Detail>
          ) : null}
          {d.by.ref ? (
            <Detail label="Agent session">
              <span className="font-mono text-[13px] break-all">{d.by.ref}</span>
            </Detail>
          ) : null}
          <Detail label="Logged">{dateTime(d.created)}</Detail>
          <Detail label="Updated">{dateTime(d.updated)}</Detail>
          {d.tags?.length ? (
            <Detail label="Tags">
              <span className="flex flex-wrap gap-1">
                {d.tags.map((t) => (
                  <span key={t} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[12px] font-medium text-ink-2">
                    {t}
                  </span>
                ))}
              </span>
            </Detail>
          ) : null}
        </dl>
        </div>
      </section>

      {d.events.length ? (
        <section className="mt-10 mb-4">
          <h2 className="text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">History</h2>
          <ul className="mt-3 space-y-2 px-1">
            {d.events.map((e, i) => (
              <li key={i} className="flex items-baseline gap-3 text-[13px]">
                <span className="w-24 shrink-0 text-ink-3">{ago(e.at)}</span>
                <span className="text-ink-2">
                  {eventText(e.kind, e.data)}
                  {e.actor ? <span className="text-ink-3"> by {modelName(e.actor)}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}

const ORIGIN_TEXT: Record<string, string> = {
  asked: "Asked in WeighIn",
  chat: "Settled in chat",
  auto: "Logged by the agent",
  compaction: "Saved during compaction",
};

function eventText(kind: string, data: unknown) {
  const p = (data ?? {}) as { confirmed?: boolean; status?: string; size?: string };
  if (kind === "decision.log") return "Logged";
  if (kind === "decision.update") {
    if (p.confirmed === true) return "Confirmed";
    if (p.confirmed === false) return "Marked unconfirmed";
    if (p.status) return p.status === "active" ? "Restored" : `Marked ${p.status}`;
    if (p.size) return `Size set to ${p.size}`;
    return "Updated";
  }
  return kind;
}

function Actions({ d, busy, onPatch }: { d: Decision; busy: boolean; onPatch: (b: { confirmed?: boolean; status?: string; size?: Size }) => void }) {
  return (
    <div className="mt-6 space-y-3 border-t border-line pt-5">
      <div className="flex flex-wrap gap-2">
        {!d.confirmed ? (
          <Button variant="primary" onClick={() => onPatch({ confirmed: true })} disabled={busy} icon={<Check size={16} />}>
            Confirm
          </Button>
        ) : null}
        {d.status === "active" ? (
          <Button variant="danger" onClick={() => onPatch({ status: "reverted" })} disabled={busy} icon={<Undo2 size={16} />}>
            Revert
          </Button>
        ) : d.status === "reverted" ? (
          <Button onClick={() => onPatch({ status: "active" })} disabled={busy} icon={<RotateCcw size={16} />}>
            Restore
          </Button>
        ) : null}
        {d.confirmed ? (
          <Button variant="ghost" onClick={() => onPatch({ confirmed: false })} disabled={busy}>
            Unconfirm
          </Button>
        ) : null}
      </div>
      <div>
        <div className="mb-1.5 text-[12px] font-medium text-ink-3">Size</div>
        <Segmented<Size>
          label="Size"
          value={d.size}
          onChange={(size) => size !== d.size && onPatch({ size })}
          size="sm"
          options={SIZES.map((s) => ({
            value: s,
            label: (
              <span className="inline-flex items-center gap-1.5">
                <span className="hidden sm:inline-flex">
                  <SizePip size={s} />
                </span>
                {sizeLabel(s)}
              </span>
            ),
          }))}
          className="w-full sm:w-auto"
        />
      </div>
    </div>
  );
}

function Lineage({ chain, current }: { chain: Decision[]; current: string }) {
  return (
    <section className="mt-6" aria-label="Lineage">
      <div className="mb-2 px-1 text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">Lineage</div>
      <ol className="no-scrollbar -mx-4 flex items-stretch gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {chain.map((c, i) => {
          const here = c.id === current;
          return (
            <Fragment key={c.id}>
              {i > 0 ? (
                <li aria-hidden className="flex shrink-0 items-center text-ink-3">
                  <ArrowRight size={15} />
                </li>
              ) : null}
              <li className="shrink-0">
                <Link
                  href={`/d/${c.id.slice(1)}`}
                  aria-current={here ? "page" : undefined}
                  className={cn(
                    "flex h-full max-w-[220px] min-w-[140px] flex-col rounded-2xl border px-3.5 py-2.5 transition-colors",
                    here ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-surface-2",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                    <span className="font-mono normal-case">{c.id}</span>
                    <span>· {here ? "this one" : c.status}</span>
                  </span>
                  <span className={cn("mt-0.5 line-clamp-2 text-[13px] leading-snug font-medium", c.status === "active" || here ? "text-ink" : "text-ink-3 line-through decoration-ink-3/50")}>
                    {c.choice}
                  </span>
                </Link>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </section>
  );
}

function TrailItem({ step, last }: { step: TrailStep; last: boolean }) {
  const k = KIND[step.t] ?? KIND.context;
  const Icon = k.icon;
  const isAnswer = step.t === "answer";
  return (
    <li className="relative flex gap-4 pb-6">
      {!last ? <span className="absolute top-9 bottom-0 left-[17px] w-px bg-line-2" aria-hidden /> : null}
      <span
        className={cn(
          "relative z-[1] grid size-[35px] shrink-0 place-items-center rounded-full border",
          step.hi ? "border-transparent bg-hl text-hl-ink" : isAnswer ? "border-accent-line bg-accent-soft text-accent" : "border-line-2 bg-surface text-ink-3",
        )}
      >
        <Icon size={16} strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1 pt-1.5">
        <div className="flex flex-wrap items-center gap-x-2 text-[12px]">
          <span className="font-semibold tracking-[0.05em] text-ink-3 uppercase">{k.label}</span>
          {step.by ? (
            <>
              <span className="text-ink-3" aria-hidden>
                ·
              </span>
              <span className="font-medium text-ink-2">{modelName(step.by)}</span>
            </>
          ) : null}
        </div>
        <p className={cn("mt-1 text-[15px] leading-relaxed whitespace-pre-wrap", step.hi ? "text-ink" : "text-ink-2")}>
          {step.hi ? <span className="marker">{step.text}</span> : step.text}
        </p>
      </div>
    </li>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-line px-4 py-3 sm:odd:border-r">
      <dt className="text-[12px] font-medium text-ink-3">{label}</dt>
      <dd className="mt-0.5 text-[14px] text-ink">{children}</dd>
    </div>
  );
}
