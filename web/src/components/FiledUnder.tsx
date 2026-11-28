import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Lightbulb, Plus, X } from "lucide-react";
import { endpoints, type DecisionPatch } from "../lib/api";
import { cn } from "../lib/format";
import { refreshAll, useTax, type TaxIndex } from "../lib/taxonomy";
import type { Decision } from "../lib/types";
import { Button, Sheet } from "./ui";
import { CategorySelect, Combobox, FieldLabel, ProjectTag, fieldClass } from "./taxonomy";

const MAX_SECONDARY = 5;

/** Where a decision lives: project, primary and secondary categories, collection. */
export function FiledUnder({ d, busy, onPatch }: { d: Decision; busy: boolean; onPatch: (b: DecisionPatch) => void }) {
  const tax = useTax();
  const cats = d.cats ?? [];
  const collections = tax.collectionsOf(d.project);
  const suggestions = (d.cat_suggest ?? "")
    .split(/,\s*/)
    .map((x) => x.trim())
    .filter(Boolean);

  return (
    <section className="mt-6" aria-labelledby="filed-under">
      <h2 id="filed-under" className="mb-2 px-1 text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">
        Filed under
      </h2>
      <div className="space-y-4 rounded-3xl border border-line bg-surface p-4 sm:p-5">
        {suggestions.map((name) => (
          <Suggestion key={name} name={name} d={d} rest={suggestions.filter((x) => x !== name)} tax={tax} busy={busy} onPatch={onPatch} />
        ))}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel>Project</FieldLabel>
            <div className="flex min-h-12 items-center rounded-xl bg-surface-2 px-3.5 text-[14px]">
              {d.project ? <ProjectTag slug={d.project} tax={tax} /> : <span className="text-ink-3">No project</span>}
            </div>
          </div>
          <div>
            <FieldLabel hint={!d.project ? "Needs a project" : undefined}>Collection</FieldLabel>
            <Combobox
              label="Collection"
              value={d.collection?.name ?? ""}
              placeholder={d.project ? "None. Type to add one" : "No project"}
              disabled={!d.project || busy}
              options={collections.map((c) => ({ value: c.name, label: c.name, meta: String(c.decisions) }))}
              clearLabel="No collection"
              createLabel={(t) => `New collection "${t}"`}
              onCommit={(v) => onPatch({ col: v })}
            />
          </div>
        </div>

        <div>
          <FieldLabel>Category</FieldLabel>
          <CategorySelect tax={tax} label="Primary category" value={d.cat ?? ""} disabled={busy} onChange={(slug) => slug && slug !== d.cat && onPatch({ cat: slug })} />
        </div>

        <div>
          <FieldLabel hint="Optional, weighted below the primary">Also about</FieldLabel>
          {cats.length ? (
            <ul className="mb-2 flex flex-wrap gap-1.5">
              {cats.map((c) => (
                <li key={c} className="inline-flex items-center rounded-lg border border-line-2 pl-2 text-[13px] text-ink-2">
                  {tax.cat(c)?.name ?? c}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onPatch({ cats: cats.filter((x) => x !== c) })}
                    className="grid size-9 place-items-center rounded-lg text-ink-3 hover:text-ink"
                    aria-label={`Remove ${tax.cat(c)?.name ?? c}`}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {cats.length < MAX_SECONDARY ? (
            <CategorySelect
              tax={tax}
              label="Add a secondary category"
              placeholder="Add a secondary category"
              value=""
              exclude={[d.cat ?? "", ...cats]}
              disabled={busy}
              onChange={(slug) => slug && onPatch({ cats: [...cats, slug] })}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}

/**
 * An agent asked for a category that doesn't exist, so the decision sits in Other.
 * Add it (then file the decision there) or dismiss it. Any other pending suggestions are sent
 * back as unknown secondaries, which the server keeps as suggestions.
 */
function Suggestion({ name, d, rest, tax, busy, onPatch }: { name: string; d: Decision; rest: string[]; tax: TaxIndex; busy: boolean; onPatch: (b: DecisionPatch) => void }) {
  const [adding, setAdding] = useState(false);
  const cats = d.cats ?? [];
  const primaryIsOther = !d.cat || d.cat === "other";
  const dismiss = () => onPatch({ cat: d.cat ?? "other", cats: [...cats, ...rest] });
  const fileUnder = (slug: string) =>
    onPatch(primaryIsOther ? { cat: slug, cats: [...cats, ...rest] } : { cat: d.cat, cats: [...cats, slug, ...rest] });

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-hl-soft px-3.5 py-3 sm:flex-row sm:items-center">
      <p className="flex min-w-0 flex-1 items-center gap-2.5 text-[14px] text-ink-2">
        <Lightbulb size={17} className="shrink-0 text-hl-ink" />
        <span className="min-w-0">
          Agent suggested: <span className="marker font-semibold text-ink">{name}</span>
        </span>
      </p>
      <div className="flex shrink-0 gap-1.5">
        <Button size="sm" variant="primary" onClick={() => setAdding(true)} disabled={busy} icon={<Plus size={14} />}>
          Add as category
        </Button>
        <Button size="sm" variant="ghost" onClick={dismiss} disabled={busy}>
          Dismiss
        </Button>
      </div>
      <AddCategorySheet open={adding} onClose={() => setAdding(false)} initialName={name} tax={tax} onAdded={fileUnder} />
    </div>
  );
}

export function AddCategorySheet({
  open,
  onClose,
  initialName = "",
  initialGroup,
  tax,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  initialName?: string;
  initialGroup?: string;
  tax: TaxIndex;
  onAdded?: (slug: string) => void;
}) {
  const groups = tax.groups.map((g) => g.grp).filter((g) => g !== "Other");
  const [name, setName] = useState(initialName);
  const [grp, setGrp] = useState(initialGroup ?? groups[0] ?? "");
  const [newGroup, setNewGroup] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setGrp(initialGroup ?? groups[0] ?? "");
    setNewGroup(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const m = useMutation({
    mutationFn: () => endpoints.addCategory({ grp: grp.trim(), name: name.trim() }),
    onSuccess: (c) => {
      void refreshAll();
      onAdded?.(c.slug);
      onClose();
    },
  });
  const ok = name.trim() && grp.trim();

  return (
    <Sheet open={open} onClose={onClose} title="New category">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) m.mutate();
        }}
      >
        <label className="block">
          <FieldLabel>Name</FieldLabel>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={fieldClass} placeholder="Analytics" />
        </label>
        <div>
          <FieldLabel>Group</FieldLabel>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Group">
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                role="radio"
                aria-checked={!newGroup && grp === g}
                onClick={() => (setNewGroup(false), setGrp(g))}
                className={cn(
                  "min-h-10 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
                  !newGroup && grp === g ? "border-accent bg-accent-soft text-accent" : "border-line-2 bg-surface text-ink-2",
                )}
              >
                {g}
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={newGroup}
              onClick={() => (setNewGroup(true), setGrp(""))}
              className={cn(
                "inline-flex min-h-10 items-center gap-1 rounded-full border border-dashed px-3.5 text-[13px] font-medium",
                newGroup ? "border-accent text-accent" : "border-line-2 text-ink-2",
              )}
            >
              <Plus size={13} /> New group
            </button>
          </div>
          {newGroup ? (
            <input type="text" autoFocus value={grp} onChange={(e) => setGrp(e.target.value)} maxLength={60} placeholder="Group name" className={cn(fieldClass, "mt-2.5")} />
          ) : null}
        </div>
        {m.error ? <p className="text-[13px] text-danger">{(m.error as Error).message}</p> : null}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!ok || m.isPending}>
          {m.isPending ? "Adding" : onAdded ? "Add and file it here" : "Add category"}
        </Button>
      </form>
    </Sheet>
  );
}

