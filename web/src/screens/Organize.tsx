import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { ChevronRight, FolderOpen, Plus } from "lucide-react";
import { endpoints } from "../lib/api";
import { cn, plural } from "../lib/format";
import { projectColor, projectLabel, refreshAll, useTax, type TaxIndex } from "../lib/taxonomy";
import type { Category, Collection, Org, Project } from "../lib/types";
import { Page, PageHeader } from "../components/Shell";
import { Button, Empty, Segmented, Sheet, Skeleton } from "../components/ui";
import { ColorPicker, ConfirmSheet, Dot, FieldLabel, fieldClass } from "../components/taxonomy";
import { AddCategorySheet } from "../components/FiledUnder";

type Tab = "orgs" | "projects" | "categories" | "collections";
const TABS: { value: Tab; label: string }[] = [
  { value: "orgs", label: "Orgs" },
  { value: "projects", label: "Projects" },
  { value: "categories", label: "Categories" },
  { value: "collections", label: "Collections" },
];

/** A write that changes the taxonomy: on success everything refetches. */
function useTaxWrite<A>(fn: (a: A) => Promise<unknown>, onDone?: () => void) {
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void refreshAll();
      onDone?.();
    },
  });
}

export function Organize() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "projects") as Tab;
  const tax = useTax();
  return (
    <>
      <PageHeader title="Organize" sub="Orgs hold projects, projects hold collections, and one category list covers them all." />
      <Page>
        <Segmented<Tab>
          label="Section"
          value={tab}
          size="sm"
          onChange={(v) =>
            setParams(
              (p) => {
                const next = new URLSearchParams(p);
                next.set("tab", v);
                return next;
              },
              { replace: true },
            )
          }
          options={TABS}
          className="mb-6 w-full"
        />
        {tax.isPending ? (
          <div className="space-y-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : tab === "orgs" ? (
          <Orgs tax={tax} />
        ) : tab === "projects" ? (
          <Projects tax={tax} />
        ) : tab === "categories" ? (
          <Categories tax={tax} />
        ) : (
          <Collections tax={tax} />
        )}
      </Page>
    </>
  );
}

// ---------- shared rows ----------
function List({ title, action, children }: { title?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-7">
      {title || action ? (
        <div className="mb-2 flex min-h-9 items-center justify-between gap-3 px-1">
          <h2 className="flex min-w-0 items-center gap-2 text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">{title}</h2>
          {action}
        </div>
      ) : null}
      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">{children}</ul>
    </section>
  );
}

function Row({ lead, title, sub, meta, onClick, first }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; meta?: ReactNode; onClick: () => void; first?: boolean }) {
  return (
    <li className={cn(!first && "border-t border-line")}>
      <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2">
        {lead ? <span className="grid w-4 shrink-0 place-items-center">{lead}</span> : null}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-ink">{title}</span>
          {sub ? <span className="block truncate text-[12px] text-ink-3">{sub}</span> : null}
        </span>
        {meta ? <span className="tabular shrink-0 text-[12px] text-ink-3">{meta}</span> : null}
        <ChevronRight size={16} className="shrink-0 text-ink-3" />
      </button>
    </li>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button size="sm" variant="ghost" onClick={onClick} icon={<Plus size={14} />} className="-mr-2 text-accent hover:text-accent">
      {children}
    </Button>
  );
}

function ErrorLine({ error }: { error: unknown }) {
  return error ? <p className="text-[13px] text-danger">{(error as Error).message}</p> : null;
}

// ---------- orgs ----------
function Orgs({ tax }: { tax: TaxIndex }) {
  const [edit, setEdit] = useState<Org | "new" | null>(null);
  const orgs = tax.data?.orgs ?? [];
  const count = (slug: string) => (tax.data?.projects ?? []).filter((p) => p.org === slug).length;
  return (
    <>
      <List title="Orgs" action={<AddButton onClick={() => setEdit("new")}>Add org</AddButton>}>
        {orgs.length ? (
          orgs.map((o, i) => (
            <Row key={o.slug} first={i === 0} lead={<Dot color={o.color || "var(--ink-3)"} size={10} />} title={o.name} sub={o.slug} meta={plural(count(o.slug), "project")} onClick={() => setEdit(o)} />
          ))
        ) : (
          <li>
            <Empty title="No orgs yet" body="Orgs group projects, for example a company and its client work. Add one, then assign projects to it." />
          </li>
        )}
      </List>
      <OrgSheet org={edit} onClose={() => setEdit(null)} projects={edit && edit !== "new" ? count(edit.slug) : 0} />
    </>
  );
}

function OrgSheet({ org, onClose, projects }: { org: Org | "new" | null; onClose: () => void; projects: number }) {
  const isNew = org === "new";
  const [name, setName] = useState("");
  const [color, setColor] = useState<string | undefined>();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!org) return;
    setName(isNew ? "" : org.name);
    setColor(isNew ? undefined : (org.color ?? undefined));
  }, [org, isNew]);
  const save = useTaxWrite(() => endpoints.addOrg({ name: name.trim(), color, slug: isNew ? undefined : (org as Org).slug }), onClose);
  const del = useTaxWrite(
    () => endpoints.deleteOrg((org as Org).slug),
    () => (setConfirm(false), onClose()),
  );
  return (
    <>
      <Sheet open={!!org && !confirm} onClose={onClose} title={isNew ? "New org" : "Edit org"}>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) save.mutate(undefined);
          }}
        >
          <label className="block">
            <FieldLabel>Name</FieldLabel>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Dottie Interactive" className={fieldClass} />
          </label>
          <div>
            <FieldLabel>Color</FieldLabel>
            <ColorPicker value={color} onChange={setColor} />
          </div>
          <ErrorLine error={save.error} />
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!name.trim() || save.isPending}>
            {save.isPending ? "Saving" : isNew ? "Add org" : "Save"}
          </Button>
          {!isNew ? (
            <button type="button" onClick={() => setConfirm(true)} className="mx-auto block min-h-10 rounded-lg px-3 text-[14px] font-medium text-danger">
              Delete org
            </button>
          ) : null}
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this org?"
        body={
          <>
            <span className="font-semibold text-ink">{org && org !== "new" ? org.name : ""}</span> goes away.{" "}
            {projects ? `Its ${plural(projects, "project")} stay, with no org.` : "No projects are in it."} Nothing else changes.
          </>
        }
        confirmLabel="Delete"
        busy={del.isPending}
        error={del.error}
        onConfirm={() => del.mutate(undefined)}
      />
    </>
  );
}

// ---------- projects ----------
function Projects({ tax }: { tax: TaxIndex }) {
  const [edit, setEdit] = useState<Project | null>(null);
  if (!tax.data?.projects.length)
    return <Empty title="No projects yet" body="A project appears the first time an agent asks a question or logs a decision with one." />;
  return (
    <>
      {tax.projectsByOrg.map((g) => (
        <List
          key={g.org?.slug ?? "_none"}
          title={
            <>
              {g.org?.color ? <Dot color={g.org.color} size={7} /> : null}
              {g.org?.name ?? "No org"}
            </>
          }
        >
          {g.projects.map((p, i) => (
            <Row
              key={p.slug}
              first={i === 0}
              lead={<Dot color={projectColor(p)} size={10} />}
              title={projectLabel(p)}
              sub={p.name ? p.slug : undefined}
              meta={`${plural(p.decisions, "decision")}${p.open ? ` · ${p.open} open` : ""}`}
              onClick={() => setEdit(p)}
            />
          ))}
        </List>
      ))}
      <ProjectSheet p={edit} onClose={() => setEdit(null)} tax={tax} />
    </>
  );
}

function ProjectSheet({ p, onClose, tax }: { p: Project | null; onClose: () => void; tax: TaxIndex }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<string | undefined>();
  const [org, setOrg] = useState("");
  const [target, setTarget] = useState("");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!p) return;
    setName(p.name ?? "");
    setColor(p.color ?? undefined);
    setOrg(p.org ?? "");
    setTarget("");
  }, [p]);
  const save = useTaxWrite(
    () =>
      endpoints.patchProject(p!.slug, {
        name: name.trim() && name.trim() !== (p!.name ?? "") ? name.trim() : undefined,
        color: color && color !== p!.color ? color : undefined,
        org: org !== (p!.org ?? "") ? org || null : undefined,
      }),
    onClose,
  );
  const merge = useTaxWrite(
    () => endpoints.patchProject(p!.slug, { merge_into: target }),
    () => (setConfirm(false), onClose()),
  );
  const others = (tax.data?.projects ?? []).filter((x) => x.slug !== p?.slug);
  const tgt = tax.project(target);
  const changed = !!p && ((name.trim() && name.trim() !== (p.name ?? "")) || (color && color !== p.color) || org !== (p.org ?? ""));

  return (
    <>
      <Sheet open={!!p && !confirm} onClose={onClose} title="Edit project">
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (changed) save.mutate(undefined);
          }}
        >
          <label className="block">
            <FieldLabel hint={p?.slug}>Name</FieldLabel>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={p?.slug} className={fieldClass} />
          </label>
          <div>
            <FieldLabel>Color</FieldLabel>
            <ColorPicker value={color ?? (p ? projectColor(p) : undefined)} onChange={setColor} />
          </div>
          <label className="block">
            <FieldLabel>Org</FieldLabel>
            <select value={org} onChange={(e) => setOrg(e.target.value)} className={cn(fieldClass, "appearance-none")}>
              <option value="">No org</option>
              {(tax.data?.orgs ?? []).map((o) => (
                <option key={o.slug} value={o.slug}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <ErrorLine error={save.error} />
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!changed || save.isPending}>
            {save.isPending ? "Saving" : "Save"}
          </Button>

          {others.length ? (
            <div className="border-t border-line pt-5">
              <FieldLabel>Merge into another project</FieldLabel>
              <p className="mb-2.5 px-0.5 text-[13px] text-ink-3">For duplicates, like the same repo logged under two names.</p>
              <div className="flex gap-2">
                <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Merge target" className={cn(fieldClass, "min-w-0 flex-1 appearance-none")}>
                  <option value="">Choose a project</option>
                  {others.map((o) => (
                    <option key={o.slug} value={o.slug}>
                      {projectLabel(o)}
                    </option>
                  ))}
                </select>
                <Button type="button" variant="danger" disabled={!target} onClick={() => setConfirm(true)} className="min-h-12">
                  Merge
                </Button>
              </div>
            </div>
          ) : null}
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Merge projects?"
        body={
          <>
            Everything in <span className="font-semibold text-ink">{p ? projectLabel(p) : ""}</span> moves into{" "}
            <span className="font-semibold text-ink">{tgt ? projectLabel(tgt) : target}</span>: {plural(p?.decisions ?? 0, "decision")}, its sessions, and its captures. Collections
            with the same name combine. Agents still using the old name land in the merged project. There is no undo for this.
          </>
        }
        confirmLabel="Merge"
        busy={merge.isPending}
        error={merge.error}
        onConfirm={() => merge.mutate(undefined)}
      />
    </>
  );
}

// ---------- categories ----------
function Categories({ tax }: { tax: TaxIndex }) {
  const [edit, setEdit] = useState<Category | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3 px-1">
        <p className="text-[13px] text-ink-3">Shared by every project. Agents file decisions with these slugs.</p>
        <Button size="sm" onClick={() => setAdding("")} icon={<Plus size={14} />}>
          New
        </Button>
      </div>
      {tax.groups.map((g) => (
        <List key={g.grp} title={g.grp} action={g.grp !== "Other" ? <AddButton onClick={() => setAdding(g.grp)}>Add</AddButton> : undefined}>
          {g.cats.map((c, i) => (
            <Row key={c.slug} first={i === 0} title={c.name} sub={c.slug} meta={plural(c.decisions, "decision")} onClick={() => setEdit(c)} />
          ))}
        </List>
      ))}
      <CategorySheet c={edit} onClose={() => setEdit(null)} tax={tax} />
      <AddCategorySheet open={adding !== null} onClose={() => setAdding(null)} initialGroup={adding || undefined} tax={tax} />
    </>
  );
}

function CategorySheet({ c, onClose, tax }: { c: Category | null; onClose: () => void; tax: TaxIndex }) {
  const [name, setName] = useState("");
  const [grp, setGrp] = useState("");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!c) return;
    setName(c.name);
    setGrp(c.grp);
  }, [c]);
  const groups = tax.groups.map((g) => g.grp);
  const isOther = c?.slug === "other";
  const save = useTaxWrite(
    () => endpoints.patchCategory(c!.slug, { name: name.trim() !== c!.name ? name.trim() : undefined, grp: grp.trim() !== c!.grp ? grp.trim() : undefined }),
    onClose,
  );
  const del = useTaxWrite(
    () => endpoints.deleteCategory(c!.slug),
    () => (setConfirm(false), onClose()),
  );
  const changed = !!c && !!name.trim() && !!grp.trim() && (name.trim() !== c.name || grp.trim() !== c.grp);

  return (
    <>
      <Sheet open={!!c && !confirm} onClose={onClose} title="Edit category">
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (changed) save.mutate(undefined);
          }}
        >
          <label className="block">
            <FieldLabel hint={c ? `slug: ${c.slug}` : undefined}>Name</FieldLabel>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={fieldClass} />
          </label>
          {!isOther ? (
            <label className="block">
              <FieldLabel hint="Pick one, or type a new group">Group</FieldLabel>
              <input type="text" list="weighin-groups" value={grp} onChange={(e) => setGrp(e.target.value)} maxLength={60} className={fieldClass} />
              <datalist id="weighin-groups">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </label>
          ) : null}
          <p className="px-0.5 text-[13px] text-ink-3">The slug stays the same, so agents that already use it keep working.</p>
          <ErrorLine error={save.error} />
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!changed || save.isPending}>
            {save.isPending ? "Saving" : "Save"}
          </Button>
          {!isOther ? (
            <button type="button" onClick={() => setConfirm(true)} className="mx-auto block min-h-10 rounded-lg px-3 text-[14px] font-medium text-danger">
              Delete category
            </button>
          ) : null}
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this category?"
        body={
          <>
            <span className="font-semibold text-ink">{c?.name}</span> is removed from the shared list.{" "}
            {c?.decisions ? `Its ${plural(c.decisions, "decision")} will move to Other, where you can refile them.` : "No decisions use it."}
          </>
        }
        confirmLabel="Delete"
        busy={del.isPending}
        error={del.error}
        onConfirm={() => del.mutate(undefined)}
      />
    </>
  );
}

// ---------- collections ----------
function Collections({ tax }: { tax: TaxIndex }) {
  const [edit, setEdit] = useState<Collection | null>(null);
  const all = tax.data?.collections ?? [];
  const projects = [...new Set(all.map((c) => c.project))];
  if (!all.length)
    return (
      <Empty
        icon={<FolderOpen size={20} />}
        title="No collections yet"
        body="Collections group work inside a project, like Offline mode or the v2 launch. Agents create them, or you can from a session or decision."
      />
    );
  return (
    <>
      {projects.map((slug) => {
        const p = tax.project(slug);
        const cols = all.filter((c) => c.project === slug);
        return (
          <List
            key={slug}
            title={
              <>
                <Dot color={projectColor(p ?? { slug })} size={7} />
                {projectLabel(p, slug)}
              </>
            }
          >
            {cols.map((c, i) => (
              <Row
                key={c.id}
                first={i === 0}
                lead={<FolderOpen size={15} className="text-ink-3" />}
                title={c.name}
                meta={`${plural(c.decisions, "decision")} · ${plural(c.sessions, "session")}`}
                onClick={() => setEdit(c)}
              />
            ))}
          </List>
        );
      })}
      <CollectionSheet c={edit} onClose={() => setEdit(null)} siblings={edit ? all.filter((x) => x.project === edit.project && x.id !== edit.id) : []} />
    </>
  );
}

function CollectionSheet({ c, onClose, siblings }: { c: Collection | null; onClose: () => void; siblings: Collection[] }) {
  const [name, setName] = useState("");
  useEffect(() => {
    if (c) setName(c.name);
  }, [c]);
  const save = useTaxWrite(() => endpoints.renameCollection(c!.id, name.trim()), onClose);
  const clash = siblings.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
  const changed = !!c && !!name.trim() && name.trim() !== c.name;
  return (
    <Sheet open={!!c} onClose={onClose} title="Rename collection">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) save.mutate(undefined);
        }}
      >
        <label className="block">
          <FieldLabel>Name</FieldLabel>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={fieldClass} />
        </label>
        {clash ? (
          <p className="rounded-xl bg-warn-soft px-3.5 py-2.5 text-[13px] text-warn">
            This project already has <span className="font-semibold">{clash.name}</span>. Saving merges the two: its{" "}
            {plural(clash.decisions + (c?.decisions ?? 0), "decision")} and {plural(clash.sessions + (c?.sessions ?? 0), "session")} end up in one collection.
          </p>
        ) : null}
        <ErrorLine error={save.error} />
        <Button type="submit" variant={clash ? "danger" : "primary"} size="lg" className="w-full" disabled={!changed || save.isPending}>
          {save.isPending ? "Saving" : clash ? "Merge collections" : "Rename"}
        </Button>
      </form>
    </Sheet>
  );
}
