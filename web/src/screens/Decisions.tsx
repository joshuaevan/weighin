import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "wouter";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronDown, FolderOpen, ScrollText, Search, X } from "lucide-react";
import { endpoints, keys, type DecisionFilters } from "../lib/api";
import { cn, groupByDay, modelName } from "../lib/format";
import { SIZES, type Decision, type Size } from "../lib/types";
import { Page, PageHeader } from "../components/Shell";
import { Avatar, Button, Empty, ErrorNote, OriginBadge, SizePip, Skeleton, sizeLabel } from "../components/ui";
import { projectLabel, useScope, useTax, type TaxIndex } from "../lib/taxonomy";
import { CatChip, ProjectTag } from "../components/taxonomy";

const PAGE = 50;

export function Decisions() {
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? "";
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (v) next.set(k, v);
        else next.delete(k);
        return next;
      },
      { replace: true },
    );

  const [text, setText] = useState(get("q"));
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (text.trim() !== get("q")) set("q", text.trim());
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const scope = useScope();
  const tax = useTax();
  // A collection only means something inside one project; drop it when the project changes.
  const prevScope = useRef(scope);
  useEffect(() => {
    if (prevScope.current !== scope && get("col")) set("col", "");
    prevScope.current = scope;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  const confirmed = get("confirmed"); // "", "yes", "no"
  const filters: DecisionFilters = {
    q: get("q") || undefined,
    project: scope || undefined,
    org: scope ? undefined : get("org") || undefined,
    cat: get("cat") || undefined,
    col: scope ? get("col") || undefined : undefined,
    min: (SIZES as readonly string[]).includes(get("size")) ? (get("size") as Size) : undefined,
    origin: get("origin") || undefined,
    status: get("status") || "active",
    unconfirmed: confirmed === "no" || undefined,
  };

  const list = useInfiniteQuery({
    queryKey: keys.decisions(filters),
    queryFn: ({ pageParam }) => endpoints.decisions({ ...filters, limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length < PAGE ? undefined : all.length * PAGE),
  });

  const rows = useMemo(() => {
    const all = list.data?.pages.flat() ?? [];
    return confirmed === "yes" ? all.filter((d) => d.confirmed) : all;
  }, [list.data, confirmed]);
  const groups = useMemo(() => groupByDay(rows), [rows]);
  const anyFilter = !!(filters.q || filters.org || filters.cat || filters.col || filters.min || filters.origin || confirmed || get("status"));
  const collections = tax.collectionsOf(scope);

  return (
    <>
      <PageHeader
        title="Decisions"
        sub={scope ? `Settled in ${projectLabel(tax.project(scope), scope)}, and how you got there.` : "Everything you and your agents settled, and how you got there."}
      />
      <Page>
        <div className="space-y-3">
          <label className="relative block">
            <span className="sr-only">Search decisions</span>
            <Search size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" />
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search titles, choices, reasons"
              className="block min-h-12 w-full rounded-2xl border border-line-2 bg-surface pr-10 pl-10 shadow-sm outline-none transition-shadow placeholder:text-ink-3 focus:border-accent focus:ring-4 focus:ring-accent-soft [&::-webkit-search-cancel-button]:hidden"
            />
            {text ? (
              <button
                onClick={() => setText("")}
                className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-ink-3 hover:text-ink"
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            ) : null}
          </label>

          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {!scope && tax.data?.orgs.length ? (
              <FilterSelect
                label="Org"
                value={get("org")}
                onChange={(v) => set("org", v)}
                options={tax.data.orgs.map((o) => ({ value: o.slug, label: o.name }))}
              />
            ) : null}
            <FilterSelect
              label="Category"
              value={get("cat")}
              onChange={(v) => set("cat", v)}
              options={[]}
              groups={tax.groups.map((g) => ({ label: g.grp, options: g.cats.map((c) => ({ value: c.slug, label: c.name })) }))}
            />
            {scope && collections.length ? (
              <FilterSelect
                label="Collection"
                value={get("col")}
                onChange={(v) => set("col", v)}
                options={collections.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            ) : null}
            <FilterSelect
              label="Size"
              value={get("size")}
              onChange={(v) => set("size", v)}
              options={SIZES.map((s) => ({ value: s, label: s === "critical" ? "Critical" : `${sizeLabel(s)} and up` }))}
            />
            <FilterSelect
              label="Origin"
              value={get("origin")}
              onChange={(v) => set("origin", v)}
              options={[
                { value: "asked", label: "Asked" },
                { value: "chat", label: "Chat" },
                { value: "auto", label: "Auto" },
                { value: "compaction", label: "Compaction" },
              ]}
            />
            <FilterSelect
              label="Confirmed"
              value={confirmed}
              onChange={(v) => set("confirmed", v)}
              options={[
                { value: "yes", label: "Confirmed" },
                { value: "no", label: "Unconfirmed" },
              ]}
            />
            <FilterSelect
              label="Status"
              value={get("status")}
              anyLabel="Active"
              onChange={(v) => set("status", v)}
              options={[
                { value: "superseded", label: "Superseded" },
                { value: "reverted", label: "Reverted" },
                { value: "all", label: "All" },
              ]}
            />
            {anyFilter ? (
              <button
                onClick={() => {
                  setText("");
                  setParams(scope ? new URLSearchParams({ project: scope }) : new URLSearchParams(), { replace: true });
                }}
                className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-medium text-ink-2 hover:text-ink"
              >
                <X size={14} /> Clear
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-6">
          {list.isPending ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[76px]" />
              ))}
            </div>
          ) : list.error ? (
            <ErrorNote error={list.error} onRetry={() => list.refetch()} />
          ) : !rows.length ? (
            <div className="rounded-3xl border border-line bg-surface">
              {anyFilter ? (
                <Empty
                  icon={<Search size={20} />}
                  title={filters.q ? `Nothing matches "${filters.q}"` : "No decisions match these filters"}
                  body="Try fewer filters, or search for a word from the reasoning instead of the title."
                />
              ) : (
                <Empty
                  icon={<ScrollText size={20} />}
                  title="The log is empty"
                  body="Agents add to it as they work, and every question you answer here becomes a decision with its reasoning attached."
                />
              )}
            </div>
          ) : (
            <div className="space-y-7">
              {groups.map((g) => (
                <section key={g.key}>
                  <h2 className="sticky top-[calc(52px+env(safe-area-inset-top))] z-10 -mx-1 mb-2 bg-bg/90 px-1 py-1.5 text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase backdrop-blur-lg lg:top-0">
                    {g.label}
                  </h2>
                  <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
                    {g.rows.map((d, i) => (
                      <li key={d.id} className={cn(i > 0 && "border-t border-line")}>
                        <DecisionRow d={d} tax={tax} showProject={!scope} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {list.hasNextPage ? (
                <div className="flex justify-center">
                  <Button onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                    {list.isFetchingNextPage ? "Loading" : "Show older decisions"}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </Page>
    </>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  groups,
  anyLabel = "Any",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  groups?: { label: string; options: { value: string; label: string }[] }[];
  anyLabel?: string;
}) {
  const cur = [...options, ...(groups ?? []).flatMap((g) => g.options)].find((o) => o.value === value);
  return (
    <label
      className={cn(
        "relative inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-within:ring-2 focus-within:ring-accent",
        cur ? "border-accent-line bg-accent-soft text-accent" : "border-line-2 bg-surface text-ink-2 hover:text-ink",
      )}
    >
      <span className={cn(cur && "opacity-70")}>{label}</span>
      {cur ? <span className="max-w-[140px] truncate font-semibold">{cur.label}</span> : null}
      <ChevronDown size={14} className="opacity-60" />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
        aria-label={label}
      >
        <option value="">{anyLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        {groups?.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function DecisionRow({ d, tax, showProject }: { d: Decision; tax: TaxIndex; showProject: boolean }) {
  const tentative = (d.origin === "auto" || d.origin === "compaction") && !d.confirmed;
  const inactive = d.status !== "active";
  return (
    <Link
      href={`/d/${d.id.slice(1)}`}
      className={cn("flex gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2", tentative && "dashed-pending")}
    >
      <div className="pt-1">
        <SizePip size={d.size} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h3 className={cn("min-w-0 flex-1 text-[15px] leading-snug font-semibold", inactive ? "text-ink-3 line-through decoration-ink-3/50" : tentative ? "text-ink-2" : "text-ink")}>
            {d.title}
          </h3>
          <span className="shrink-0 pt-0.5 font-mono text-[12px] text-ink-3">{d.id}</span>
        </div>
        <p className={cn("mt-0.5 line-clamp-2 text-[14px] leading-snug", tentative ? "text-ink-3" : "text-ink-2")}>{d.choice}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <OriginBadge origin={d.origin} confirmed={d.confirmed} />
          {d.status !== "active" ? (
            <span className="inline-flex h-[22px] items-center rounded-md bg-surface-2 px-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{d.status}</span>
          ) : null}
          {d.cat ? <CatChip slug={d.cat} tax={tax} /> : null}
          {d.cats?.map((c) => <CatChip key={c} slug={c} tax={tax} faint />)}
          {showProject && d.project ? <ProjectTag slug={d.project} tax={tax} className="max-w-[140px] text-[12px]" /> : null}
          {d.collection ? (
            <span className="inline-flex max-w-[140px] items-center gap-1 text-[12px] text-ink-3">
              <FolderOpen size={12} className="shrink-0" />
              <span className="truncate">{d.collection.name}</span>
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-1.5">
            {d.by.human ? <Avatar name={d.by.human} size={20} /> : null}
            {d.by.model ? (
              <span className="max-w-[130px] truncate rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-2" title={d.by.model}>
                {modelName(d.by.model)}
              </span>
            ) : null}
          </span>
        </div>
      </div>
    </Link>
  );
}
