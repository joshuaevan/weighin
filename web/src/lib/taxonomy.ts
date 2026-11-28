import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { endpoints, keys, queryClient } from "./api";
import { signal, useSignal } from "./store";
import type { Category, Collection, Org, Project, Taxonomy } from "./types";

export function useTaxonomy() {
  return useQuery({ queryKey: keys.taxonomy, queryFn: endpoints.taxonomy, staleTime: 30_000 });
}

/** After any taxonomy write: names, counts, and filters can all shift, so refetch everything. */
export const refreshAll = () => queryClient.invalidateQueries();

// ---------- colors ----------
/** Project and org colors. Chosen to read on both themes. */
export const PALETTE = ["#7950f2", "#00a3d4", "#2f9e6e", "#d28a2e", "#d6457a", "#4c6ef5", "#0ca5a5", "#c2412d", "#8a8fa8", "#a855f7"];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export const projectColor = (p?: { slug: string; color?: string | null }) => (p ? p.color || PALETTE[hash(p.slug) % PALETTE.length] : "var(--ink-3)");
export const projectLabel = (p?: { slug: string; name?: string | null }, slug?: string) => p?.name || p?.slug || slug || "";

// ---------- lookups ----------
export type TaxIndex = {
  data?: Taxonomy;
  project: (slug?: string) => Project | undefined;
  org: (slug?: string | null) => Org | undefined;
  cat: (slug?: string) => Category | undefined;
  groups: { grp: string; cats: Category[] }[];
  collectionsOf: (project?: string) => Collection[];
  projectsByOrg: { org?: Org; projects: Project[] }[];
};

export function indexTaxonomy(data?: Taxonomy): TaxIndex {
  const projects = new Map((data?.projects ?? []).map((p) => [p.slug, p]));
  const orgs = new Map((data?.orgs ?? []).map((o) => [o.slug, o]));
  const cats = new Map((data?.categories ?? []).map((c) => [c.slug, c]));
  const groups: { grp: string; cats: Category[] }[] = [];
  for (const c of data?.categories ?? []) {
    const g = groups.find((x) => x.grp === c.grp);
    if (g) g.cats.push(c);
    else groups.push({ grp: c.grp, cats: [c] });
  }
  const byOrg: { org?: Org; projects: Project[] }[] = (data?.orgs ?? []).map((o) => ({ org: o, projects: [] as Project[] }));
  const loose: Project[] = [];
  for (const p of data?.projects ?? []) {
    const g = p.org ? byOrg.find((x) => x.org?.slug === p.org) : undefined;
    (g ? g.projects : loose).push(p);
  }
  const sortP = (a: Project, b: Project) => projectLabel(a).localeCompare(projectLabel(b));
  byOrg.forEach((g) => g.projects.sort(sortP));
  loose.sort(sortP);
  return {
    data,
    project: (s) => (s ? projects.get(s) : undefined),
    org: (s) => (s ? orgs.get(s) : undefined),
    cat: (s) => (s ? cats.get(s) : undefined),
    groups,
    collectionsOf: (p) => (p ? (data?.collections ?? []).filter((c) => c.project === p) : []),
    projectsByOrg: [...byOrg.filter((g) => g.projects.length), ...(loose.length ? [{ projects: loose }] : [])],
  };
}

export function useTax(): TaxIndex & { isPending: boolean } {
  const q = useTaxonomy();
  const idx = useMemo(() => indexTaxonomy(q.data), [q.data]);
  return { ...idx, isPending: q.isPending };
}

// ---------- project scope (the switcher) ----------
const SCOPE_KEY = "weighin.project";

function initialScope(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("project");
    if (fromUrl !== null) return fromUrl;
    return localStorage.getItem(SCOPE_KEY) ?? "";
  } catch {
    return "";
  }
}

export const scopeSignal = signal(initialScope());

/** Persist in localStorage and mirror into ?project= on the current URL. "" means all projects. */
export function setScope(slug: string) {
  try {
    if (slug) localStorage.setItem(SCOPE_KEY, slug);
    else localStorage.removeItem(SCOPE_KEY);
  } catch {
    /* storage blocked */
  }
  scopeSignal.set(slug);
  syncScopeToUrl();
}

export function syncScopeToUrl() {
  const url = new URL(window.location.href);
  const want = scopeSignal.get();
  if ((url.searchParams.get("project") ?? "") === want) return;
  if (want) url.searchParams.set("project", want);
  else url.searchParams.delete("project");
  // wouter listens for replaceState, so filters reading the search stay in step.
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

export const useScope = () => useSignal(scopeSignal);

/** Keep ?project= on every route the user lands on, and adopt it when a link carries one. */
export function useScopeUrlSync(location: string, search: string) {
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("project");
    if (fromUrl !== null && fromUrl !== scopeSignal.get()) setScope(fromUrl);
    else syncScopeToUrl();
  }, [location, search]);
}
