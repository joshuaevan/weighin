import { QueryClient } from "@tanstack/react-query";
import { humanSignal, needsLogin } from "./store";
import type { Capture, Category, Decision, DecisionDetail, Org, Question, Session, Size, Stats, Taxonomy, Verdict } from "./types";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Header values must be Latin-1. A name outside that still goes in the body as `by`.
const headerSafe = (s: string) => (/^[\x20-\x7e\xa0-\xff]*$/.test(s) ? s : "");

export async function api<T>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  const human = headerSafe(humanSignal.get());
  if (human) headers["x-weighin-human"] = human;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: "same-origin",
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "Can't reach the WeighIn server.");
  }
  if (res.status === 401 && path !== "/api/login") {
    needsLogin.set(true);
    throw new ApiError(401, "Sign in to continue.");
  }
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: true,
      retry: (count, err) => !(err instanceof ApiError && (err.status === 401 || err.status === 404 || err.status === 400)) && count < 2,
    },
  },
});

// ---------- endpoints ----------
export type DecisionFilters = {
  q?: string;
  project?: string;
  min?: Size;
  origin?: string;
  status?: string;
  unconfirmed?: boolean;
  org?: string;
  cat?: string;
  col?: string;
};

const qs = (o: Record<string, string | number | boolean | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "" && v !== false) p.set(k, v === true ? "1" : String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export type DecisionPatch = { confirmed?: boolean; status?: string; size?: Size; cat?: string; cats?: string[]; col?: string | null };

export type AnswerBody = { answer?: unknown; note?: string; delegate?: boolean; skip?: boolean; by?: string };

export const endpoints = {
  stats: () => api<Stats>("/api/stats"),
  taxonomy: () => api<Taxonomy>("/api/taxonomy"),
  patchProject: (slug: string, body: { name?: string; color?: string; org?: string | null; merge_into?: string }) =>
    api<Taxonomy>(`/api/projects/${encodeURIComponent(slug)}`, { method: "PATCH", body }),
  addOrg: (body: { name: string; slug?: string; color?: string }) => api<Org>("/api/orgs", { method: "POST", body }),
  deleteOrg: (slug: string) => api<{ ok: boolean }>(`/api/orgs/${encodeURIComponent(slug)}`, { method: "DELETE" }),
  addCategory: (body: { grp: string; name: string }) => api<Category>("/api/categories", { method: "POST", body }),
  patchCategory: (slug: string, body: { grp?: string; name?: string; sort?: number }) =>
    api<{ ok: boolean }>(`/api/categories/${encodeURIComponent(slug)}`, { method: "PATCH", body }),
  deleteCategory: (slug: string) => api<{ ok: boolean }>(`/api/categories/${encodeURIComponent(slug)}`, { method: "DELETE" }),
  renameCollection: (id: number, name: string) => api<{ ok: boolean }>(`/api/collections/${id}`, { method: "PATCH", body: { name } }),
  sessions: (f: { project?: string; org?: string } = {}) => api<Session[]>(`/api/sessions${qs(f)}`),
  session: (n: string) => api<Session>(`/api/sessions/S${n}`),
  patchSession: (id: string, body: { title?: string; project?: string; col?: string | null }) =>
    api<Session>(`/api/sessions/${id}`, { method: "PATCH", body }),
  answer: (qid: string, body: AnswerBody) => api<Question>(`/api/questions/${qid}/answer`, { method: "POST", body }),
  saveDraft: (qid: string, items: Record<string, Verdict | null>) => api<Question>(`/api/questions/${qid}/draft`, { method: "POST", body: { items } }),
  closeSession: (id: string) => api<Session>(`/api/sessions/${id}/close`, { method: "POST" }),
  reopenSession: (id: string) => api<Session>(`/api/sessions/${id}/reopen`, { method: "POST" }),
  decisions: (f: DecisionFilters & { limit?: number; offset?: number }) =>
    api<Decision[]>(`/api/decisions${qs({ ...f, status: f.status ?? "active" })}`),
  decision: (n: string) => api<DecisionDetail>(`/api/decisions/D${n}`),
  patchDecision: (id: string, body: DecisionPatch) =>
    api<Decision>(`/api/decisions/${id}`, { method: "PATCH", body }),
  captures: () => api<Capture[]>("/api/captures"),
  login: (token: string) => api<{ ok: boolean }>("/api/login", { method: "POST", body: { token } }),
  logout: () => api<{ ok: boolean }>("/api/logout", { method: "POST" }),
};

export const keys = {
  stats: ["stats"] as const,
  taxonomy: ["taxonomy"] as const,
  sessions: (f: { project?: string } = {}) => ["sessions", f] as const,
  session: (n: string) => ["session", n] as const,
  decisions: (f: DecisionFilters) => ["decisions", f] as const,
  decision: (n: string) => ["decision", n] as const,
  captures: ["captures"] as const,
};
