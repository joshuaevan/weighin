import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, CircleDashed, FolderOpen, Inbox as InboxIcon, UserRound } from "lucide-react";
import { endpoints, keys } from "../lib/api";
import { ago, cn, plural } from "../lib/format";
import { useHuman } from "../lib/store";
import { projectColor, projectLabel, useScope, useTax, type TaxIndex } from "../lib/taxonomy";
import { ProjectTag } from "../components/taxonomy";
import type { Session, Stats } from "../lib/types";
import { Page, PageHeader } from "../components/Shell";
import { Chip, Empty, ErrorNote, ModelChip, Ring, SectionLabel, Skeleton } from "../components/ui";
import { SettingsSheet } from "../components/SettingsSheet";

export function Inbox() {
  const scope = useScope();
  const tax = useTax();
  const filter = scope ? { project: scope } : {};
  const sessions = useQuery({ queryKey: keys.sessions(filter), queryFn: () => endpoints.sessions(filter) });
  const stats = useScopedStats(scope, tax);
  const human = useHuman();
  const [settings, setSettings] = useState(false);

  const open = (sessions.data ?? []).filter((s) => s.status === "open");
  const done = (sessions.data ?? []).filter((s) => s.status !== "open").slice(0, 12);
  const waiting = open.reduce((n, s) => n + s.counts.open, 0);

  return (
    <>
      <PageHeader
        title={scope ? projectLabel(tax.project(scope), scope) : "Inbox"}
        sub={
          sessions.isPending
            ? " "
            : waiting
              ? `${plural(waiting, "question")} waiting on you`
              : "You're all caught up."
        }
      />
      <Page>
        <StatsStrip stats={stats} />

        {!human ? (
          <button
            onClick={() => setSettings(true)}
            className="mt-4 flex min-h-12 w-full items-center gap-3 rounded-2xl border border-dashed border-line-2 px-4 text-left text-[14px] text-ink-2 transition-colors hover:bg-surface-2"
          >
            <UserRound size={18} className="text-ink-3" />
            <span className="flex-1">Add your name so your answers carry it.</span>
            <ArrowRight size={16} className="text-ink-3" />
          </button>
        ) : null}

        <section className="mt-8">
          <SectionLabel>Waiting on you</SectionLabel>
          {sessions.isPending ? (
            <div className="space-y-2.5">
              <Skeleton className="h-[92px]" />
              <Skeleton className="h-[92px]" />
            </div>
          ) : sessions.error ? (
            <ErrorNote error={sessions.error} onRetry={() => sessions.refetch()} />
          ) : open.length ? (
            <ul className="space-y-2.5">
              {open.map((s) => (
                <li key={s.id} className="fade-in">
                  <SessionCard s={s} tax={tax} showProject={!scope} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-3xl border border-line bg-surface">
              <Empty
                icon={<InboxIcon size={22} />}
                title={scope ? `Nothing open in ${projectLabel(tax.project(scope), scope)}` : "Nothing needs you right now"}
                body={
                  scope
                    ? "Agents working in this project haven't asked anything new. Switch to All projects to see the rest."
                    : "When an agent hits a fork it can't settle alone, the question lands here and your phone gets a ping."
                }
              />
            </div>
          )}
        </section>

        {done.length ? (
          <section className="mt-10">
            <SectionLabel>Recently answered</SectionLabel>
            <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
              {done.map((s, i) => (
                <li key={s.id} className={cn(i > 0 && "border-t border-line")}>
                  <AnsweredRow s={s} tax={tax} showProject={!scope} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </Page>
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
    </>
  );
}

/** Global stats, or, with a project picked, the same three numbers for that project. */
function useScopedStats(scope: string, tax: TaxIndex): Partial<Stats> | undefined {
  const global = useQuery({ queryKey: keys.stats, queryFn: endpoints.stats, enabled: !scope });
  const unconfirmed = useQuery({
    queryKey: keys.decisions({ project: scope, unconfirmed: true, status: "active" }),
    queryFn: () => endpoints.decisions({ project: scope, unconfirmed: true, limit: 500 }),
    enabled: !!scope,
  });
  const captures = useQuery({ queryKey: keys.captures, queryFn: endpoints.captures, enabled: !!scope });
  if (!scope) return global.data;
  return {
    open_questions: tax.project(scope)?.open ?? 0,
    unconfirmed: unconfirmed.data?.length,
    pending_captures: captures.data?.filter((c) => c.project === scope && c.status === "pending").length,
  };
}

function StatsStrip({ stats }: { stats?: Partial<Stats> }) {
  const items = [
    { label: "Open questions", value: stats?.open_questions, href: "/" },
    { label: "Unconfirmed", value: stats?.unconfirmed, href: "/d?confirmed=no" },
    { label: "Pending captures", value: stats?.pending_captures, href: "/captures" },
  ];
  return (
    <div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      {items.map((it, i) => (
        <Link
          key={it.label}
          href={it.href}
          className={cn("group flex min-h-[72px] flex-col justify-center px-3.5 py-3 transition-colors hover:bg-surface-2 sm:px-5", i > 0 && "border-l border-line")}
        >
          <span className={cn("tabular text-[22px] leading-none font-semibold tracking-tight", it.value ? "text-ink" : "text-ink-3")}>
            {it.value ?? "-"}
          </span>
          <span className="mt-1.5 text-[12px] leading-tight text-ink-3 group-hover:text-ink-2">{it.label}</span>
        </Link>
      ))}
    </div>
  );
}

function SessionCard({ s, tax, showProject }: { s: Session; tax: TaxIndex; showProject: boolean }) {
  return (
    <Link
      href={`/s/${s.id.slice(1)}`}
      className="group relative block overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card transition-[border-color,transform,box-shadow] duration-200 hover:border-line-2 active:scale-[0.995] sm:p-5 sm:pl-6"
    >
      {s.project ? <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: projectColor(tax.project(s.project) ?? { slug: s.project }) }} /> : null}
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
            {showProject && s.project ? <ProjectTag slug={s.project} tax={tax} className="max-w-[60%]" /> : <span className="font-mono">{s.id}</span>}
            {s.collection ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <FolderOpen size={12} className="shrink-0" />
                <span className="truncate">{s.collection.name}</span>
              </span>
            ) : null}
            <span aria-hidden>·</span>
            <span>{ago(s.updated)}</span>
          </div>
          <h3 className="serif mt-1 text-[19px] leading-snug font-medium text-ink">{s.title}</h3>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <ModelChip model={s.by.model} client={s.by.client} />
            {s.counts.blocking ? (
              <Chip tone="warn">
                <CircleDashed size={12} strokeWidth={2.4} />
                {s.counts.blocking} blocking
              </Chip>
            ) : null}
            <span className="text-[12px] text-ink-3">{plural(s.counts.open, "open question")}</span>
          </div>
        </div>
        <Ring value={s.counts.answered} total={s.counts.total} size={44} />
      </div>
    </Link>
  );
}

function AnsweredRow({ s, tax, showProject }: { s: Session; tax: TaxIndex; showProject: boolean }) {
  return (
    <Link href={`/s/${s.id.slice(1)}`} className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ok-soft text-ok">
        <Check size={15} strokeWidth={2.6} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-medium text-ink">{s.title}</div>
        <div className="truncate text-[12px] text-ink-3">
          {showProject && s.project ? `${projectLabel(tax.project(s.project), s.project)} · ` : ""}
          {s.collection ? `${s.collection.name} · ` : ""}
          {plural(s.counts.total, "question")} · {ago(s.updated)}
        </div>
      </div>
      <ArrowRight size={16} className="shrink-0 text-ink-3" />
    </Link>
  );
}
