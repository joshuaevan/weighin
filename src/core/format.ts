// Compact text renderers for agents. Agents read these, so they stay terse:
// no JSON braces, no repeated keys, ids first so they can be referenced back.

import type { Decision, Question, Session, Store } from "./store.ts";
import { isList, listLines, listProgress, listText } from "./lists.ts";
import { categoryLine } from "./taxonomy.ts";

const day = (iso: string) => iso.slice(0, 10);
const who = (b: { human?: string; model?: string }) => [b.human, b.model].filter(Boolean).join("+");

export function fmtDecision(d: Decision, opts: { why?: boolean } = {}): string {
  const flags = [d.origin !== "asked" && d.origin !== "chat" ? d.origin : "", d.confirmed ? "" : "unconfirmed", d.status !== "active" ? d.status : ""]
    .filter(Boolean)
    .join(",");
  let line = `- ${d.id} ${d.size}${d.cat ? ` ${d.cat}` : ""} · ${d.title}: ${d.choice}`;
  if (opts.why !== false && d.why) line += ` · why: ${oneLine(d.why, 220)}`;
  if (d.alts?.length) line += ` · not: ${d.alts.map((a) => a.label).join(", ")}`;
  line += ` [${[who(d.by), day(d.created), flags, d.collection ? `in "${d.collection.name}"` : "", d.supersedes ? `replaces ${d.supersedes}` : ""].filter(Boolean).join(" ")}]`;
  return line;
}

export function fmtAnswer(q: Question): string {
  const head = `- ${q.id} ${q.prompt}`;
  if (q.status === "delegated") return `${head} → you decide${q.note ? ` · note: ${oneLine(q.note, 400)}` : ""}`;
  if (q.status === "skipped") return `${head} → skipped${q.note ? ` · note: ${oneLine(q.note, 400)}` : ""}`;
  let s = `${head} → ${q.answer_text}`;
  if (q.kind === "matrix" && q.answer && typeof q.answer === "object") {
    const a = q.answer as { scores?: unknown; weights?: unknown };
    if (a.weights) s += ` · weights ${JSON.stringify(a.weights)}`;
    if (a.scores) s += ` · rescored ${JSON.stringify(a.scores)}`;
  }
  if (q.note) s += ` · note: ${oneLine(q.note, 600)}`;
  if (q.decision) s += ` (${q.decision})`;
  if (isList(q.kind)) for (const line of listLines(q, q.answer)) s += `\n  ${line}`;
  return s;
}

/** A list the human is partway through. Worded so an agent cannot mistake it for a final answer. */
export function fmtPartial(q: Question): string {
  const p = listProgress(q, q.draft);
  const sofar = q.kind === "duel" ? "" : listText(q, q.draft);
  let s = `- ${q.id} ${q.prompt} → PARTIAL, not final (${p.done}/${p.total} ${p.unit})${sofar ? `: ${sofar}` : ""}`;
  for (const line of listLines(q, q.draft)) s += `\n  ${line}`;
  return s;
}

/** Still blocked. Says what is left. */
export function fmtWaiting(s: Session): string {
  return `Still waiting: ${s.id} "${s.title}" has ${s.counts.open} open${s.counts.blocking ? ` (${s.counts.blocking} blocking)` : ""}.`;
}

export function fmtSession(s: Session): string {
  const c = s.counts;
  return `- ${s.id} "${s.title}"${s.project ? ` (${s.project}${s.collection ? ` / ${s.collection.name}` : ""})` : ""} ${c.answered}/${c.total} answered${c.blocking ? `, ${c.blocking} blocking open` : ""}`;
}

export function fmtAsk(r: { session: Session; added: string[]; url: string }): string {
  const range = r.added.length > 1 ? `${r.added[0]}..${r.added[r.added.length - 1]}` : r.added[0];
  return `${r.session.id} "${r.session.title}": queued ${r.added.length} (${range}). Human answers at ${r.url}. Fetch later with weighin_answers session=${r.session.id}. Blocked on it? Run \`weighin wait ${r.session.id}\` as a background command (or call weighin_wait): it returns the answers when they are in.`;
}

export function fmtAnswers(r: { items: Question[]; open: Session[]; partial?: Question[] }): string {
  const out: string[] = [];
  if (!r.items.length) out.push("No new answers.");
  else {
    out.push(`${r.items.length} new answer${r.items.length > 1 ? "s" : ""}:`);
    out.push(...r.items.map(fmtAnswer));
  }
  if (r.partial?.length)
    out.push("In progress. The human is partway through these lists: nothing below is final and any of it can still change.", ...r.partial.map(fmtPartial));
  if (r.open.length) out.push(`Still open: ${r.open.map((s) => `${s.id} ${s.counts.open} left${s.counts.blocking ? ` (${s.counts.blocking} blocking)` : ""}`).join("; ")}`);
  return out.join("\n");
}

export function fmtLog(ds: Decision[]): string {
  return `Logged ${ds.map((d) => `${d.id} ${d.size}`).join(", ")}.`;
}

export function fmtBrief(store: Store, data: ReturnType<Store["briefData"]>): string {
  const { project, session, decisions, hidden, open, fresh, stats } = data;
  const out: string[] = [];
  out.push(`# WeighIn brief${session ? `: ${session.id} "${session.title}"` : project ? `: ${project}` : ""}`);
  if (session?.context) out.push(oneLine(session.context, 600));
  const summary = [
    `${decisions.length} decision${decisions.length === 1 ? "" : "s"}`,
    hidden ? `${hidden} minor hidden (min=minor to show)` : "",
    open.length ? `${open.length} open session${open.length === 1 ? "" : "s"}` : "",
    fresh.length ? `${fresh.length} answer${fresh.length === 1 ? "" : "s"} not picked up` : "",
    stats.pending_captures ? `${stats.pending_captures} capture${stats.pending_captures === 1 ? "" : "s"} unprocessed` : "",
  ].filter(Boolean);
  out.push(summary.join(" · "));
  if (fresh.length) out.push("", "## New answers", ...fresh.map(fmtAnswer));
  if (decisions.length) out.push("", "## Decisions (newest first)", ...decisions.map((d) => fmtDecision(d)));
  if (open.length) out.push("", "## Waiting on the human", ...open.map((s) => `${fmtSession(s)} ${store.url(`/s/${s.id.slice(1)}`)}`));
  out.push("", `Categories: ${categoryLine(store.db)}`);
  return out.join("\n");
}

export function oneLine(s: string, max: number) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

export function fmtDecisionDetail(d: Decision, chain: Decision[]): string {
  const out = [`${d.id} ${d.size} · ${d.title}`, `Choice: ${d.choice}`];
  const where = [d.project, d.collection?.name].filter(Boolean).join(" / ");
  if (d.cat || where) out.push(`Filed: ${[d.cat ? `${d.cat}${d.cats?.length ? ` (+${d.cats.join(", ")})` : ""}` : "", where].filter(Boolean).join(" · ")}${d.cat_suggest ? ` · agent suggested category "${d.cat_suggest}"` : ""}`);
  if (d.why) out.push(`Why: ${d.why}`);
  if (d.alts?.length) out.push(`Rejected: ${d.alts.map((a) => `${a.label}${a.why_not ? ` (${a.why_not})` : ""}`).join("; ")}`);
  if (d.trail?.length) {
    out.push("Trail:");
    d.trail.forEach((s, i) => out.push(`${i + 1}. ${s.hi ? "★ " : ""}${s.t}${s.by ? ` (${s.by})` : ""}: ${oneLine(s.text, 500)}`));
  }
  const by = [d.by.human, d.by.model].filter(Boolean).join(" + ");
  out.push(`${by || "unknown"}${d.by.client ? ` via ${d.by.client}` : ""} · ${d.origin} · ${d.confirmed ? "confirmed" : "unconfirmed"} · ${d.status} · ${day(d.created)}`);
  if (chain.length > 1) out.push(`Lineage: ${chain.map((c) => (c.id === d.id ? `${c.id} (this)` : c.id)).join(" → ")}`);
  return out.join("\n");
}

export function fmtSessionDetail(s: Session): string {
  const out = [`${s.id} "${s.title}"${s.project ? ` (${s.project})` : ""} · ${s.status} · ${s.counts.answered}/${s.counts.total} answered`];
  if (s.context) out.push(oneLine(s.context, 800));
  for (const q of s.questions ?? []) {
    if (q.status === "open" && isList(q.kind) && listProgress(q, q.draft).done) out.push(fmtPartial(q));
    else if (q.status === "open") out.push(`- ${q.id} open${q.blocking ? " BLOCKING" : ""}: ${q.prompt}`);
    else out.push(fmtAnswer(q));
  }
  return out.join("\n");
}
