import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArrowRight } from "lucide-react";
import { endpoints, keys } from "../lib/api";
import { ago, clientName, cn, modelName } from "../lib/format";
import type { Capture } from "../lib/types";
import { projectLabel, useScope, useTax } from "../lib/taxonomy";
import { Page, PageHeader } from "../components/Shell";
import { Empty, ErrorNote, Skeleton } from "../components/ui";

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-hl-soft text-hl-ink" },
  processed: { label: "Processed", cls: "bg-ok-soft text-ok" },
  failed: { label: "Failed", cls: "bg-danger-soft text-danger" },
};

export function Captures() {
  const q = useQuery({ queryKey: keys.captures, queryFn: endpoints.captures });
  const scope = useScope();
  const tax = useTax();
  const rows = (q.data ?? []).filter((c) => !scope || c.project === scope);
  return (
    <>
      <PageHeader title="Captures" sub="Transcript snapshots saved before an agent compacts its context, so decisions made in chat aren't lost." />
      <Page>
        {q.isPending ? (
          <div className="space-y-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : q.error ? (
          <ErrorNote error={q.error} onRetry={() => q.refetch()} />
        ) : !rows.length ? (
          <div className="rounded-3xl border border-line bg-surface">
            <Empty
              icon={<Archive size={20} />}
              title={scope ? `No captures for ${projectLabel(tax.project(scope), scope)}` : "No captures yet"}
              body="When an agent's context fills up, its hook can send the transcript here first. WeighIn pulls the decisions out of it."
            />
          </div>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
            {rows.map((c, i) => (
              <li key={c.id} className={cn(i > 0 && "border-t border-line")}>
                <CaptureRow c={c} />
              </li>
            ))}
          </ul>
        )}
      </Page>
    </>
  );
}

function CaptureRow({ c }: { c: Capture }) {
  const st = STATUS[c.status] ?? { label: c.status, cls: "bg-surface-2 text-ink-2" };
  const found = c.result?.decisions ?? [];
  return (
    <div className="px-4 py-3.5">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[12px] text-ink-3">{c.id}</span>
        <span className={cn("inline-flex h-[22px] items-center rounded-md px-1.5 text-[11px] font-semibold tracking-wide uppercase", st.cls)}>{st.label}</span>
        <span className="ml-auto text-[12px] text-ink-3">{ago(c.created)}</span>
      </div>
      <div className="mt-1.5 text-[14px] text-ink">
        {[c.project, c.by.model ? modelName(c.by.model) : clientName(c.by.client), c.trigger].filter(Boolean).join(" · ") || "Transcript"}
        <span className="text-ink-3"> · {c.chars < 1000 ? `${c.chars} characters` : `${Math.round(c.chars / 1000).toLocaleString()}k characters`}</span>
      </div>
      {c.error ? <p className="mt-1 text-[13px] text-danger">{c.error}</p> : null}
      {found.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[13px] text-ink-2">
          <span>Found</span>
          {found.map((id) => (
            <Link key={id} href={`/d/${id.slice(1)}`} className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-surface-2 px-2 font-mono text-[12px] font-medium text-ink hover:bg-surface-3">
              {id} <ArrowRight size={12} />
            </Link>
          ))}
        </div>
      ) : c.status === "processed" ? (
        <p className="mt-1 text-[13px] text-ink-3">No decisions in this one.</p>
      ) : null}
    </div>
  );
}
