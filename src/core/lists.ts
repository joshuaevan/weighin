// List questions: one question, many items, one small call per item.
//   review     keep, replace, or reject each item
//   bucket     put each item in one of the options
//   rate       score each item on the scale
//   shortlist  pick a few items out of many
//   duel       compare two at a time until the whole list is ordered
// Progress is saved per item in `draft` before the answer is final, so a long list survives several sittings.

import { WeighinError, type Item, type Question, type Verdict } from "./store.ts";
import type { QuestionInT } from "./schema.ts";

export const LIST_KINDS = ["review", "bucket", "rate", "shortlist", "duel"];
export const isList = (kind: string) => LIST_KINDS.includes(kind);

type ListQ = Pick<Question, "kind" | "items" | "options" | "scale" | "pick">;
type Entries = Record<string, Verdict>;

const entries = (a: unknown): Entries => (a && typeof a === "object" && !Array.isArray(a) ? (a as Entries) : {});
const quote = (it: Item) => `${it.k} "${it.text}"`;
const rejectNote = (v: unknown) => (v && typeof v === "object" ? String((v as { reject?: unknown }).reject ?? "") : "");

export function normItems(items: QuestionInT["items"]): Item[] | undefined {
  if (!items) return undefined;
  return items.map((it, i) => {
    if (typeof it === "string") return { k: String(i + 1), text: it };
    const out: Item = { k: it.k ?? String(i + 1), text: it.text };
    if (it.note) out.note = it.note;
    if (it.alts?.length) out.alts = it.alts;
    if (it.rec) out.rec = it.rec;
    return out;
  });
}

export function validateListQuestion(q: QuestionInT) {
  const bad = (m: string): never => {
    throw new WeighinError(400, `"${q.prompt}": ${m}`);
  };
  const items = normItems(q.items) ?? [];
  const least = q.kind === "review" || q.kind === "bucket" || q.kind === "rate" ? 1 : 2;
  if (items.length < least) bad(`${q.kind} needs at least ${least} item${least > 1 ? "s" : ""}`);
  if (q.kind === "duel" && items.length > 32) bad("duel takes at most 32 items");
  if (new Set(items.map((it) => it.k)).size !== items.length) bad("item keys must be unique");
  if (items.some((it) => /[>\s]/.test(it.k))) bad("item keys cannot contain spaces or >");
  if (q.kind === "bucket" && (!q.options || q.options.length < 2)) bad("bucket needs at least 2 options to sort into");
}

/** Checks one saved entry. Returns the value to store, or undefined to clear it. */
export function entryCheck(q: ListQ & { id: string }) {
  const texts = new Map((q.items ?? []).map((it) => [it.k, it.text]));
  const opts = new Set((q.options ?? []).map((o) => o.k));
  const min = q.scale?.min ?? 1;
  const max = q.scale?.max ?? 5;
  const bad = (m: string): never => {
    throw new WeighinError(400, `${q.id}: ${m}`);
  };
  return (k: string, v: unknown): Verdict | undefined => {
    if (q.kind === "duel") {
      const [a, b, ...rest] = k.split(">");
      if (rest.length || a === b || !texts.has(a) || !texts.has(b)) bad(`"${k}" is not winner>loser with two item keys`);
      return v === true ? true : v === null || v === false ? undefined : bad(`${k} must be true`);
    }
    if (!texts.has(k)) bad(`no item ${k}`);
    if (v === null || v === undefined) return undefined;
    switch (q.kind) {
      case "review": {
        if (typeof v === "boolean") return v;
        // A replacement that matches the original is a keep; an empty one is nothing.
        if (typeof v === "string") return !v.trim() ? undefined : v.trim() === texts.get(k) ? true : v.trim().slice(0, 500);
        if (typeof v === "object" && typeof (v as { reject?: unknown }).reject === "string") {
          const why = rejectNote(v).trim().slice(0, 300);
          return why ? { reject: why } : false;
        }
        return bad(`item ${k} takes true (keep), false (reject), { reject: "why" }, or replacement text`);
      }
      case "bucket":
        return opts.has(String(v)) ? String(v) : bad(`item ${k} needs an option key`);
      case "rate":
        return typeof v === "number" && v >= min && v <= max ? v : bad(`item ${k} needs a number ${min}-${max}`);
      case "shortlist":
        return v === true ? true : v === false ? undefined : bad(`item ${k} takes true or false`);
    }
    return bad("not a list question");
  };
}

/** Throws on a bad final answer. Returns the tidied answer to store. */
export function validateListAnswer(q: ListQ & { id: string }, a: unknown): unknown {
  const bad = (m: string): never => {
    throw new WeighinError(400, `${q.id}: ${m}`);
  };
  const items = q.items ?? [];
  if (q.kind === "shortlist" || q.kind === "duel") {
    if (!Array.isArray(a)) return bad("answer must be an array of item keys");
    const keys = a.map(String);
    const known = new Set(items.map((it) => it.k));
    if (new Set(keys).size !== keys.length || keys.some((k) => !known.has(k))) bad("answer must be distinct item keys");
    if (q.kind === "duel") return keys.length === items.length ? keys : bad("answer must order every item, best first");
    if (!keys.length) bad("pick at least one item");
    if (q.pick && keys.length > q.pick) bad(`pick at most ${q.pick}`);
    return items.filter((it) => keys.includes(it.k)).map((it) => it.k);
  }
  if (!a || typeof a !== "object" || Array.isArray(a)) return bad("answer must be an object keyed by item key");
  const check = entryCheck(q);
  const given = a as Record<string, unknown>;
  const out: Entries = {};
  for (const it of items) {
    const v = check(it.k, given[it.k]);
    if (v === undefined) bad(`item ${it.k} has no answer`);
    else out[it.k] = v;
  }
  const extra = Object.keys(given).find((k) => !(k in out));
  if (extra !== undefined) bad(`no item ${extra}`);
  return out;
}

/** Splits a review answer (or its saved progress) into kept, changed, and rejected. */
export function reviewParts(q: Pick<Question, "items">, a: unknown) {
  const v = entries(a);
  const out = { kept: 0, changed: [] as { k: string; from: string; to: string }[], rejected: [] as { it: Item; why: string }[] };
  for (const it of q.items ?? []) {
    const x = v[it.k];
    if (x === true) out.kept++;
    else if (typeof x === "string") out.changed.push({ k: it.k, from: it.text, to: x });
    else if (x === false || (x && typeof x === "object")) out.rejected.push({ it, why: rejectNote(x) });
  }
  return out;
}

/** Most comparisons a merge sort of n items can need. */
export function duelMax(n: number): number {
  return n < 2 ? 0 : duelMax(Math.ceil(n / 2)) + duelMax(Math.floor(n / 2)) + n - 1;
}

/** How far along the human is, from saved progress. */
export function listProgress(q: ListQ, draft: unknown): { done: number; total: number; unit: string } {
  const v = entries(draft);
  const n = q.items?.length ?? 0;
  if (q.kind === "duel") return { done: Object.keys(v).length, total: duelMax(n), unit: "comparisons at most" };
  const done = (q.items ?? []).filter((it) => v[it.k] !== undefined).length;
  if (q.kind === "shortlist") return { done, total: q.pick ?? n, unit: "picked" };
  return { done, total: n, unit: "done" };
}

/** One-line summary of a list answer. Also works on saved progress for review, bucket, and rate. */
export function listText(q: ListQ, a: unknown): string {
  const items = q.items ?? [];
  const byKey = new Map(items.map((it) => [it.k, it]));
  const v = entries(a);
  switch (q.kind) {
    case "review": {
      const p = reviewParts(q, a);
      return [p.kept ? `${p.kept} kept` : "", p.changed.length ? `${p.changed.length} changed` : "", p.rejected.length ? `${p.rejected.length} rejected` : ""]
        .filter(Boolean)
        .join(", ");
    }
    case "bucket":
      return (q.options ?? [])
        .map((o) => ({ o, n: items.filter((it) => v[it.k] === o.k).length }))
        .filter((x) => x.n)
        .map((x) => `${x.o.label} ${x.n}`)
        .join(", ");
    case "rate": {
      const nums = items.map((it) => v[it.k]).filter((x): x is number => typeof x === "number");
      return nums.length ? `${nums.length} rated, average ${(nums.reduce((s, x) => s + x, 0) / nums.length).toFixed(1)}` : "";
    }
    case "shortlist": {
      const keys = Array.isArray(a) ? a.map(String) : items.filter((it) => v[it.k] === true).map((it) => it.k);
      return keys.map((k) => `"${byKey.get(k)?.text ?? k}"`).join(", ");
    }
    case "duel":
      return Array.isArray(a) ? a.map((k, i) => `${i + 1}. ${byKey.get(String(k))?.text ?? k}`).join("  ") : "";
  }
  return "";
}

/**
 * Detail lines under the summary. Review lists only what changed: the agent already has the list,
 * so kept items would only cost context. Shortlist and duel say everything in the summary line.
 */
export function listLines(q: ListQ, a: unknown): string[] {
  const items = q.items ?? [];
  const v = entries(a);
  if (q.kind === "review") {
    const p = reviewParts(q, a);
    return [
      ...p.changed.map((c) => `${c.k} "${c.from}" → "${c.to}"`),
      ...p.rejected.map((r) => `${quote(r.it)} → rejected${r.why ? `: ${r.why}` : ""}`),
    ];
  }
  if (q.kind === "bucket")
    return (q.options ?? [])
      .map((o) => ({ o, in: items.filter((it) => v[it.k] === o.k) }))
      .filter((x) => x.in.length)
      .map((x) => `${x.o.k} ${x.o.label} (${x.in.length}): ${x.in.map(quote).join("; ")}`);
  if (q.kind === "rate") {
    const scores = [...new Set(items.map((it) => v[it.k]).filter((x): x is number => typeof x === "number"))].sort((x, y) => y - x);
    return scores.map((s) => `${s}: ${items.filter((it) => v[it.k] === s).map(quote).join("; ")}`);
  }
  return [];
}
