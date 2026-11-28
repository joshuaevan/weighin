import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FolderOpen, Pencil } from "lucide-react";
import { endpoints, keys, queryClient } from "../lib/api";
import { projectColor, projectLabel, refreshAll, useTax } from "../lib/taxonomy";
import type { Session } from "../lib/types";
import { Button, Sheet } from "./ui";
import { Combobox, Dot, FieldLabel } from "./taxonomy";

/** Project and collection line under a session title, with an edit sheet. */
export function SessionFiling({ s, n }: { s: Session; n: string }) {
  const tax = useTax();
  const [open, setOpen] = useState(false);
  const p = tax.project(s.project);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group -ml-2 mt-2 inline-flex min-h-10 max-w-full items-center gap-2 rounded-xl px-2 text-left text-[13px] transition-colors hover:bg-surface-2"
        aria-label="Change project or collection"
      >
        {s.project ? (
          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-ink">
            <Dot color={projectColor(p ?? { slug: s.project })} />
            <span className="truncate">{projectLabel(p, s.project)}</span>
          </span>
        ) : (
          <span className="text-ink-3">No project</span>
        )}
        <span className="text-ink-3" aria-hidden>
          /
        </span>
        <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-2">
          <FolderOpen size={13} className="shrink-0 text-ink-3" />
          <span className="truncate">{s.collection?.name ?? "No collection"}</span>
        </span>
        <Pencil size={13} className="shrink-0 text-ink-3 opacity-70 group-hover:opacity-100" />
      </button>
      <FileSessionSheet open={open} onClose={() => setOpen(false)} s={s} n={n} />
    </>
  );
}

function FileSessionSheet({ open, onClose, s, n }: { open: boolean; onClose: () => void; s: Session; n: string }) {
  const tax = useTax();
  const [project, setProject] = useState(s.project ?? "");
  const [col, setCol] = useState(s.collection?.name ?? "");
  useEffect(() => {
    if (!open) return;
    setProject(s.project ?? "");
    setCol(s.collection?.name ?? "");
  }, [open, s.project, s.collection?.name]);

  const m = useMutation({
    // Always send col: a collection belongs to one project, so it's re-resolved inside the new one.
    mutationFn: () => endpoints.patchSession(s.id, { project: project.trim(), col: col.trim() || null }),
    onSuccess: (updated) => {
      queryClient.setQueryData<Session>(keys.session(n), (old) => (old ? { ...old, ...updated, questions: old.questions } : old));
      void refreshAll();
      onClose();
    },
  });

  const known = tax.project(project);
  const collections = tax.collectionsOf(known?.slug ?? project);
  const changed = project !== (s.project ?? "") || col !== (s.collection?.name ?? "");

  return (
    <Sheet open={open} onClose={onClose} title="File this session">
      <div className="space-y-5">
        <div>
          <FieldLabel>Project</FieldLabel>
          <Combobox
            label="Project"
            value={known ? projectLabel(known) : project}
            placeholder="Pick or type a project"
            options={(tax.data?.projects ?? []).map((p) => ({ value: p.slug, label: projectLabel(p), meta: p.slug !== projectLabel(p) ? p.slug : undefined }))}
            createLabel={(t) => `New project "${t}"`}
            onCommit={(v) => {
              if (!v || v === project) return;
              setProject(v);
              setCol("");
            }}
          />
        </div>
        <div>
          <FieldLabel hint="Answers in this session follow it">Collection</FieldLabel>
          <Combobox
            label="Collection"
            value={col}
            disabled={!project.trim()}
            placeholder="None. Type to add one"
            options={collections.map((c) => ({ value: c.name, label: c.name, meta: String(c.sessions + c.decisions) }))}
            clearLabel="No collection"
            createLabel={(t) => `New collection "${t}"`}
            onCommit={(v) => setCol(v ?? "")}
          />
        </div>
        {m.error ? <p className="text-[13px] text-danger">{(m.error as Error).message}</p> : null}
        <Button variant="primary" size="lg" className="w-full" disabled={!changed || !project.trim() || m.isPending} onClick={() => m.mutate()}>
          {m.isPending ? "Saving" : "Save"}
        </Button>
      </div>
    </Sheet>
  );
}
