import { QueryClient } from "@tanstack/react-query";
import { humanSignal, needsLogin } from "./store";
import type { Capture, Decision, DecisionDetail, ProjectRow, Question, Session, Size, Stats } from "./types";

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
};

const qs = (o: Record<string, string | number | boolean | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "" && v !== false) p.set(k, v === true ? "1" : String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export type AnswerBody = { answer?: unknown; note?: string; delegate?: boolean; skip?: boolean; by?: string };

export const endpoints = {
  stats: () => api<Stats>("/api/stats"),
  projects: () => api<ProjectRow[]>("/api/projects"),
  sessions: () => api<Session[]>("/api/sessions"),
  session: (n: string) => api<Session>(`/api/sessions/S${n}`),
  answer: (qid: string, body: AnswerBody) => api<Question>(`/api/questions/${qid}/answer`, { method: "POST", body }),
  closeSession: (id: string) => api<Session>(`/api/sessions/${id}/close`, { method: "POST" }),
  reopenSession: (id: string) => api<Session>(`/api/sessions/${id}/reopen`, { method: "POST" }),
  decisions: (f: DecisionFilters & { limit?: number; offset?: number }) =>
    api<Decision[]>(`/api/decisions${qs({ ...f, status: f.status ?? "active" })}`),
  decision: (n: string) => api<DecisionDetail>(`/api/decisions/D${n}`),
  patchDecision: (id: string, body: { confirmed?: boolean; status?: string; size?: Size }) =>
    api<Decision>(`/api/decisions/${id}`, { method: "PATCH", body }),
  captures: () => api<Capture[]>("/api/captures"),
  login: (token: string) => api<{ ok: boolean }>("/api/login", { method: "POST", body: { token } }),
  logout: () => api<{ ok: boolean }>("/api/logout", { method: "POST" }),
};

export const keys = {
  stats: ["stats"] as const,
  projects: ["projects"] as const,
  sessions: ["sessions"] as const,
  session: (n: string) => ["session", n] as const,
  decisions: (f: DecisionFilters) => ["decisions", f] as const,
  decision: (n: string) => ["decision", n] as const,
  captures: ["captures"] as const,
};
