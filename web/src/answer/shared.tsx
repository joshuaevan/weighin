import type { ReactNode } from "react";
import { cn } from "../lib/format";
import { matrixTotals, type ListDraft, type MatrixAnswer, type Question } from "../lib/types";
import { duelState, winsFromOrder } from "./duel";

export type InputProps<T> = { q: Question; value: T; onChange: (v: T) => void };

/** The highlighter tag that marks what the agent recommends. */
export function RecTag({ className, children = "Agent's pick" }: { className?: string; children?: ReactNode }) {
  return (
    <span className={cn("marker inline-block text-[11px] leading-[18px] font-semibold tracking-wide text-hl-ink uppercase", className)}>{children}</span>
  );
}

const splitKeys = (s?: string) => (s ? s.split(/[\s,;>]+/).filter(Boolean) : []);

export function optionKeys(q: Question) {
  return (q.options ?? []).map((o) => o.k);
}

export function recKeys(q: Question): string[] {
  const keys = new Set(optionKeys(q));
  return splitKeys(q.rec).filter((k) => keys.has(k));
}

export function recBool(q: Question): boolean | undefined {
  const r = q.rec?.trim().toLowerCase();
  if (r === "yes" || r === "true" || r === "y") return true;
  if (r === "no" || r === "false" || r === "n") return false;
  return undefined;
}

export function scaleOf(q: Question) {
  return { min: q.scale?.min ?? 1, max: q.scale?.max ?? 5, lo: q.scale?.lo, hi: q.scale?.hi };
}

export function recNumber(q: Question): number | undefined {
  if (q.rec === undefined) return undefined;
  const n = Number(q.rec);
  const { min, max } = scaleOf(q);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

export function defaultWeights(q: Question) {
  return (q.criteria ?? []).map((c) => c.weight ?? 1);
}

export function defaultScores(q: Question): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  const n = q.criteria?.length ?? 0;
  for (const o of q.options ?? []) {
    const s = q.scores?.[o.k] ?? [];
    out[o.k] = Array.from({ length: n }, (_, i) => s[i] ?? 0);
  }
  return out;
}

export function winnerOf(totals: Record<string, number>): string | undefined {
  let best: string | undefined;
  let top = -1;
  let tie = false;
  for (const [k, v] of Object.entries(totals)) {
    if (v > top) (top = v), (best = k), (tie = false);
    else if (v === top) tie = true;
  }
  return tie || top <= 0 ? undefined : best;
}

export type MatrixDraft = { pick?: string; scores: Record<string, number[]>; weights: number[] };

/** Where the draft starts: the saved answer if there is one, otherwise the agent's recommendation. */
export function initialDraft(q: Question): unknown {
  const answered = q.status === "answered" ? q.answer : undefined;
  const keys = optionKeys(q);
  switch (q.kind) {
    case "choice":
      return answered ?? (recKeys(q)[0] || undefined);
    case "multi":
      return Array.isArray(answered) ? answered : recKeys(q);
    case "rank": {
      if (Array.isArray(answered)) {
        const a = answered.map(String).filter((k) => keys.includes(k));
        return [...a, ...keys.filter((k) => !a.includes(k))];
      }
      const r = recKeys(q);
      return [...r, ...keys.filter((k) => !r.includes(k))];
    }
    case "yesno":
      return typeof answered === "boolean" ? answered : recBool(q);
    case "scale":
      return typeof answered === "number" ? answered : recNumber(q);
    case "text":
      return typeof answered === "string" ? answered : "";
    case "matrix": {
      const a = (answered ?? {}) as Partial<MatrixAnswer>;
      const scores = { ...defaultScores(q), ...(a.scores ?? {}) };
      const weights = a.weights ?? defaultWeights(q);
      const pick = a.pick ?? (recKeys(q)[0] || winnerOf(matrixTotals(q, scores, weights)));
      return { pick, scores, weights } satisfies MatrixDraft;
    }
    case "review":
    case "bucket":
    case "rate":
      return { ...((answered ?? q.draft ?? {}) as ListDraft) };
    case "shortlist":
      return Array.isArray(answered) ? Object.fromEntries(answered.map((k) => [String(k), true])) : { ...(q.draft ?? {}) };
    case "duel":
      return Array.isArray(answered) ? winsFromOrder(itemKeys(q), answered.map(String)) : { ...(q.draft ?? {}) };
    default:
      return answered;
  }
}

export const isList = (q: Question) => ["review", "bucket", "rate", "shortlist", "duel"].includes(q.kind);

export function itemKeys(q: Question) {
  return (q.items ?? []).map((it) => it.k);
}

/** How far through a list the human is. kept, changed, and rejected only mean something for a review. */
export function listCounts(q: Question, v: ListDraft | undefined) {
  const out = { total: q.items?.length ?? 0, done: 0, left: 0, kept: 0, changed: 0, rejected: 0 };
  for (const it of q.items ?? []) {
    const x = v?.[it.k];
    if (x === undefined) out.left++;
    else if (x === true) out.kept++;
    else if (typeof x === "string") out.changed++;
    else out.rejected++;
  }
  out.done = out.total - out.left;
  return out;
}

export function isComplete(q: Question, v: unknown): boolean {
  switch (q.kind) {
    case "choice":
      return typeof v === "string" && v.length > 0;
    case "multi":
    case "rank":
      return Array.isArray(v) && v.length > 0;
    case "yesno":
      return typeof v === "boolean";
    case "scale":
      return typeof v === "number";
    case "text":
      return typeof v === "string" && v.trim().length > 0;
    case "matrix":
      return !!(v as MatrixDraft | undefined)?.pick;
    case "review":
    case "bucket":
    case "rate":
      return listCounts(q, v as ListDraft).left === 0;
    case "shortlist":
      return listCounts(q, v as ListDraft).done > 0;
    case "duel":
      return !!duelState(itemKeys(q), (v ?? {}) as ListDraft).order;
    default:
      return v !== undefined;
  }
}

const sameScores = (a: Record<string, number[]>, b: Record<string, number[]>) =>
  Object.keys({ ...a, ...b }).every((k) => (a[k] ?? []).every((x, i) => x === (b[k] ?? [])[i]));

/** The answer body for the API. Matrix sends scores/weights only when the human changed them. */
export function toAnswer(q: Question, v: unknown): unknown {
  if (q.kind === "text") return String(v ?? "").trim();
  if (q.kind === "shortlist") return itemKeys(q).filter((k) => (v as ListDraft)[k] === true);
  if (q.kind === "duel") return duelState(itemKeys(q), v as ListDraft).order;
  if (q.kind !== "matrix") return v;
  const d = v as MatrixDraft;
  const out: MatrixAnswer = { pick: d.pick! };
  if (!sameScores(d.scores, defaultScores(q))) out.scores = d.scores;
  if (d.weights.some((w, i) => w !== defaultWeights(q)[i])) out.weights = d.weights;
  return out;
}
