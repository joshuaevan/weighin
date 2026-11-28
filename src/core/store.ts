import type { DB } from "./db.ts";
import { tx } from "./db.ts";
import {
  IMPACTS,
  type ActorT,
  type AnswerInT,
  type AskInT,
  type BriefInT,
  type CaptureInT,
  type DecisionInT,
  type ImpactT,
  type LogInT,
  type QuestionInT,
  type TrailT,
} from "./schema.ts";

export class WeighinError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const now = () => new Date().toISOString();
const j = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));
const pj = <T>(v: unknown): T | undefined => (typeof v === "string" && v.length ? (JSON.parse(v) as T) : undefined);
const clean = <T extends Record<string, unknown>>(o: T): T => {
  for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === null) delete o[k];
  return o;
};

// ---------- ids ----------
export const sid = (n: number) => `S${n}`;
export const did = (n: number) => `D${n}`;
export const qid = (s: number, seq: number) => `S${s}.${seq}`;

export function parseId(raw: string | undefined, prefix: "S" | "D" | "C"): number | undefined {
  if (!raw) return undefined;
  const m = String(raw).trim().match(new RegExp(`^${prefix}?(\\d+)$`, "i"));
  if (!m) throw new WeighinError(400, `Bad id "${raw}", expected ${prefix}<number>`);
  return Number(m[1]);
}

export function parseQid(raw: string): { session: number; seq: number } {
  const m = String(raw).trim().match(/^S?(\d+)\.(\d+)$/i);
  if (!m) throw new WeighinError(400, `Bad question id "${raw}", expected S<n>.<n>`);
  return { session: Number(m[1]), seq: Number(m[2]) };
}

// ---------- public shapes ----------
export type Option = { k: string; label: string; detail?: string; pros?: string[]; cons?: string[] };
export type Criterion = { label: string; weight?: number };
export type By = { human?: string; model?: string; client?: string; ref?: string };

export type Question = {
  id: string;
  session: string;
  seq: number;
  kind: string;
  prompt: string;
  why?: string;
  impact?: string;
  options?: Option[];
  criteria?: Criterion[];
  scores?: Record<string, number[]>;
  rec?: string;
  scale?: { min: number; max: number; lo?: string; hi?: string };
  blocking: boolean;
  size: ImpactT;
  status: "open" | "answered" | "delegated" | "skipped";
  answer?: unknown;
  answer_text?: string;
  note?: string;
  answered_by?: string;
  answered_at?: string;
  consumed_at?: string;
  decision?: string;
};

export type Session = {
  id: string;
  title: string;
  project?: string;
  context?: string;
  status: "open" | "answered" | "closed";
  by: By;
  created: string;
  updated: string;
  counts: { total: number; open: number; answered: number; blocking: number };
  questions?: Question[];
};

export type Decision = {
  id: string;
  title: string;
  choice: string;
  why?: string;
  alts?: { label: string; why_not?: string }[];
  trail?: TrailT[];
  size: ImpactT;
  origin: string;
  confirmed: boolean;
  status: "active" | "superseded" | "reverted";
  supersedes?: string;
  superseded_by?: string;
  tags?: string[];
  project?: string;
  session?: string;
  question?: string;
  by: By;
  created: string;
  updated: string;
};

export type Capture = {
  id: string;
  project?: string;
  trigger?: string;
  status: string;
  chars: number;
  result?: { decisions: string[] };
  error?: string;
  by: By;
  created: string;
  processed_at?: string;
};

export type Hooks = {
  onSessionOpened?: (s: Session, added: number) => void;
  onSessionAnswered?: (s: Session) => void;
  onCapture?: (id: number) => void;
  onChange?: (kind: string, subject: string) => void;
};

type Row = Record<string, any>;

const byOf = (r: Row): By => clean({ human: r.human, model: r.model, client: r.client, ref: r.ref });

const sizeRank = (s: string) => Math.max(0, IMPACTS.indexOf(s as ImpactT));

const letters = "ABCDEFGHIJKL";

function normOptions(opts: QuestionInT["options"]): Option[] | undefined {
  if (!opts) return undefined;
  return opts.map((o, i) => clean({ ...o, k: o.k ?? letters[i] }) as Option);
}

export function answerText(q: Pick<Question, "kind" | "options" | "scale" | "criteria">, a: unknown): string {
  const label = (k: unknown) => {
    const o = q.options?.find((x) => x.k === k);
    return o ? `${o.k} ${o.label}` : String(k);
  };
  switch (q.kind) {
    case "choice":
      return label(a);
    case "multi":
      return Array.isArray(a) ? a.map(label).join(", ") : label(a);
    case "rank":
      return Array.isArray(a) ? a.map((k, i) => `${i + 1}. ${label(k)}`).join("  ") : String(a);
    case "yesno":
      return a === true || a === "yes" ? "yes" : "no";
    case "scale":
      return `${a}${q.scale ? `/${q.scale.max}` : "/5"}`;
    case "matrix": {
      const m = (a ?? {}) as { pick?: string };
      return m.pick ? label(m.pick) : JSON.stringify(a);
    }
    default:
      return typeof a === "string" ? a : JSON.stringify(a);
  }
}

export function matrixTotals(
  q: Pick<Question, "options" | "criteria" | "scores">,
  scores = q.scores,
  weights?: number[],
): Record<string, number> {
  const out: Record<string, number> = {};
  const crit = q.criteria ?? [];
  for (const o of q.options ?? []) {
    const s = scores?.[o.k] ?? [];
    let total = 0;
    let wsum = 0;
    crit.forEach((c, i) => {
      const w = weights?.[i] ?? c.weight ?? 1;
      total += (s[i] ?? 0) * w;
      wsum += w * 5;
    });
    out[o.k] = wsum ? Math.round((total / wsum) * 100) : 0;
  }
  return out;
}

export type StoreOpts = { publicUrl?: string; defaultHuman?: string; hooks?: Hooks };

export class Store {
  db: DB;
  opts: StoreOpts;
  constructor(db: DB, opts: StoreOpts = {}) {
    this.db = db;
    this.opts = opts;
  }

  url(path: string) {
    return this.opts.publicUrl ? `${this.opts.publicUrl.replace(/\/$/, "")}${path}` : path;
  }

  private event(kind: string, subject: string, actor?: string, data?: unknown) {
    this.db
      .prepare("INSERT INTO events (at, actor, kind, subject, data) VALUES (?, ?, ?, ?, ?)")
      .run(now(), actor ?? null, kind, subject, j(data));
    const cb = this.opts.hooks?.onChange;
    if (cb) setImmediate(() => cb(kind, subject));
  }

  private actor(by?: ActorT): By {
    return clean({ human: by?.human ?? this.opts.defaultHuman, model: by?.model, client: by?.client, ref: by?.ref });
  }

  // ---------- rows -> shapes ----------
  private toQuestion(r: Row): Question {
    const q: Question = clean({
      id: qid(r.session_id, r.seq),
      session: sid(r.session_id),
      seq: r.seq,
      kind: r.kind,
      prompt: r.prompt,
      why: r.why,
      impact: r.impact,
      options: pj<Option[]>(r.options),
      criteria: pj<Criterion[]>(r.criteria),
      scores: pj<Record<string, number[]>>(r.scores),
      rec: r.rec,
      scale: pj(r.scale),
      blocking: !!r.blocking,
      size: r.size,
      status: r.status,
      answer: pj(r.answer),
      note: r.note,
      answered_by: r.answered_by,
      answered_at: r.answered_at,
      consumed_at: r.consumed_at,
      decision: r.decision_id ? did(r.decision_id) : undefined,
    }) as Question;
    if (q.status === "answered") q.answer_text = answerText(q, q.answer);
    return q;
  }

  private counts(sessionId: number) {
    const r = this.db
      .prepare(
        `SELECT COUNT(*) total,
          SUM(status = 'open') open,
          SUM(status != 'open') answered,
          SUM(status = 'open' AND blocking = 1) blocking
         FROM questions WHERE session_id = ?`,
      )
      .get(sessionId) as Row;
    return { total: r.total ?? 0, open: r.open ?? 0, answered: r.answered ?? 0, blocking: r.blocking ?? 0 };
  }

  private toSession(r: Row, withQuestions = false): Session {
    const s: Session = clean({
      id: sid(r.id),
      title: r.title,
      project: r.project,
      context: r.context,
      status: r.status,
      by: byOf(r),
      created: r.created_at,
      updated: r.updated_at,
      counts: this.counts(r.id),
    }) as Session;
    if (withQuestions) {
      s.questions = (
        this.db.prepare("SELECT * FROM questions WHERE session_id = ? ORDER BY seq").all(r.id) as Row[]
      ).map((q) => this.toQuestion(q));
    }
    return s;
  }

  private toDecision(r: Row): Decision {
    const next = this.db.prepare("SELECT id FROM decisions WHERE supersedes = ? ORDER BY id DESC LIMIT 1").get(r.id) as
      | Row
      | undefined;
    let question: string | undefined;
    if (r.question_id) {
      const q = this.db.prepare("SELECT session_id, seq FROM questions WHERE id = ?").get(r.question_id) as Row | undefined;
      if (q) question = qid(q.session_id, q.seq);
    }
    return clean({
      id: did(r.id),
      title: r.title,
      choice: r.choice,
      why: r.why,
      alts: pj(r.alts),
      trail: pj(r.trail),
      size: r.size,
      origin: r.origin,
      confirmed: !!r.confirmed,
      status: r.status,
      supersedes: r.supersedes ? did(r.supersedes) : undefined,
      superseded_by: next ? did(next.id) : undefined,
      tags: pj(r.tags),
      project: r.project,
      session: r.session_id ? sid(r.session_id) : undefined,
      question,
      by: byOf(r),
      created: r.created_at,
      updated: r.updated_at,
    }) as Decision;
  }

  private sessionRow(id: number): Row {
    const r = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as Row | undefined;
    if (!r) throw new WeighinError(404, `No session ${sid(id)}`);
    return r;
  }

  // ---------- sessions & questions ----------
  ask(input: AskInT): { session: Session; added: string[]; url: string } {
    const by = this.actor(input.by);
    for (const q of input.questions) validateQuestion(q);
    const result = tx(this.db, () => {
      let sessionId = parseId(input.session, "S");
      const t = now();
      if (sessionId) {
        this.sessionRow(sessionId);
        this.db
          .prepare("UPDATE sessions SET status = 'open', updated_at = ?, context = COALESCE(?, context) WHERE id = ?")
          .run(t, input.context ?? null, sessionId);
      } else {
        if (!input.title) throw new WeighinError(400, "title is required for a new session");
        const r = this.db
          .prepare(
            `INSERT INTO sessions (title, project, context, human, model, client, ref, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(input.title, input.project ?? null, input.context ?? null, by.human ?? null, by.model ?? null, by.client ?? null, by.ref ?? null, t, t);
        sessionId = Number(r.lastInsertRowid);
        this.event("session.open", sid(sessionId), by.model ?? by.client, { title: input.title });
      }
      const maxSeq = (this.db.prepare("SELECT COALESCE(MAX(seq), 0) m FROM questions WHERE session_id = ?").get(sessionId) as Row).m;
      const ins = this.db.prepare(
        `INSERT INTO questions (session_id, seq, kind, prompt, why, impact, options, criteria, scores, rec, scale, blocking, size, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const added: string[] = [];
      input.questions.forEach((q, i) => {
        const seq = maxSeq + i + 1;
        ins.run(
          sessionId!,
          seq,
          q.kind,
          q.prompt,
          q.why ?? null,
          q.impact ?? null,
          j(normOptions(q.options)),
          j(q.criteria),
          j(q.scores),
          q.rec ?? null,
          j(q.scale),
          q.blocking ? 1 : 0,
          q.size ?? "moderate",
          t,
        );
        added.push(qid(sessionId!, seq));
      });
      this.event("question.add", sid(sessionId), by.model ?? by.client, { added });
      return { sessionId, added };
    });
    const session = this.toSession(this.sessionRow(result.sessionId));
    this.opts.hooks?.onSessionOpened?.(session, result.added.length);
    return { session, added: result.added, url: this.url(`/s/${result.sessionId}`) };
  }

  getSession(raw: string): Session {
    return this.toSession(this.sessionRow(parseId(raw, "S")!), true);
  }

  listSessions(f: { status?: string; project?: string; limit?: number } = {}): Session[] {
    const where: string[] = [];
    const args: any[] = [];
    if (f.status) (where.push("status = ?"), args.push(f.status));
    if (f.project) (where.push("project = ?"), args.push(f.project));
    const rows = this.db
      .prepare(
        `SELECT * FROM sessions ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, updated_at DESC LIMIT ?`,
      )
      .all(...args, f.limit ?? 100) as Row[];
    return rows.map((r) => this.toSession(r));
  }

  closeSession(raw: string, status: "closed" | "open" = "closed"): Session {
    const id = parseId(raw, "S")!;
    this.sessionRow(id);
    this.db.prepare("UPDATE sessions SET status = ?, updated_at = ? WHERE id = ?").run(status, now(), id);
    this.event(`session.${status}`, sid(id));
    return this.getSession(raw);
  }

  answer(rawQid: string, input: AnswerInT): Question {
    const { session, seq } = parseQid(rawQid);
    const human = input.by ?? this.opts.defaultHuman;
    let becameAnswered = false;
    const out = tx(this.db, () => {
      const r = this.db.prepare("SELECT * FROM questions WHERE session_id = ? AND seq = ?").get(session, seq) as Row | undefined;
      if (!r) throw new WeighinError(404, `No question ${rawQid}`);
      const q = this.toQuestion(r);
      const t = now();
      const status = input.skip ? "skipped" : input.delegate ? "delegated" : "answered";
      if (status === "answered") validateAnswer(q, input.answer);
      this.db
        .prepare(
          `UPDATE questions SET status = ?, answer = ?, note = ?, answered_by = ?, answered_at = ?, consumed_at = NULL WHERE id = ?`,
        )
        .run(status, status === "answered" ? j(input.answer) : null, input.note ?? null, human ?? null, t, r.id);
      this.event(`question.${status}`, qid(session, seq), human, { answer: input.answer, note: input.note });

      if (status === "answered" && q.kind !== "text") {
        const decisionId = this.decisionFromAnswer(r, q, input, human);
        this.db.prepare("UPDATE questions SET decision_id = ? WHERE id = ?").run(decisionId, r.id);
      } else if (r.decision_id) {
        // Answer withdrawn or turned into skip/delegate: the earlier decision no longer stands.
        this.db.prepare("UPDATE decisions SET status = 'reverted', updated_at = ? WHERE id = ?").run(t, r.decision_id);
        this.db.prepare("UPDATE questions SET decision_id = NULL WHERE id = ?").run(r.id);
      }
      const c = this.counts(session);
      const srow = this.sessionRow(session);
      if (c.open === 0 && srow.status === "open") {
        this.db.prepare("UPDATE sessions SET status = 'answered', updated_at = ? WHERE id = ?").run(t, session);
        becameAnswered = true;
      } else {
        this.db.prepare("UPDATE sessions SET updated_at = ? WHERE id = ?").run(t, session);
      }
      return this.toQuestion(this.db.prepare("SELECT * FROM questions WHERE id = ?").get(r.id) as Row);
    });
    if (becameAnswered) this.opts.hooks?.onSessionAnswered?.(this.getSession(sid(session)));
    return out;
  }

  private decisionFromAnswer(r: Row, q: Question, input: AnswerInT, human?: string): number {
    const s = this.sessionRow(r.session_id);
    const text = answerText(q, input.answer);
    const chosen = new Set<string>();
    if (q.kind === "choice") chosen.add(String(input.answer));
    if (q.kind === "multi" && Array.isArray(input.answer)) input.answer.forEach((k) => chosen.add(String(k)));
    if (q.kind === "matrix") chosen.add(String((input.answer as any)?.pick));
    if (q.kind === "rank" && Array.isArray(input.answer)) chosen.add(String(input.answer[0]));

    const trail: TrailT[] = [];
    if (s.context) trail.push({ t: "context", text: truncate(s.context, 400) });
    if (q.why) trail.push({ t: "context", text: q.why, by: s.model ?? undefined });
    for (const o of q.options ?? []) {
      const bits = [o.label, o.detail, o.pros?.length ? `+ ${o.pros.join("; ")}` : "", o.cons?.length ? `- ${o.cons.join("; ")}` : ""];
      trail.push({ t: "option", text: `${o.k}: ${bits.filter(Boolean).join(" · ")}`, hi: chosen.has(o.k) || undefined });
    }
    if (q.kind === "matrix") {
      const a = (input.answer ?? {}) as { scores?: Record<string, number[]>; weights?: number[] };
      const totals = matrixTotals(q, a.scores ?? q.scores, a.weights);
      trail.push({
        t: "evidence",
        text: `Weighted scores: ${Object.entries(totals).map(([k, v]) => `${k} ${v}`).join(", ")}`,
      });
    }
    trail.push({ t: "question", text: q.prompt, by: s.model ?? undefined });
    if (q.rec) {
      const rec =
        q.kind === "multi" || q.kind === "rank" ? [q.rec] : q.kind === "matrix" ? { pick: q.rec } : q.kind === "yesno" ? q.rec === "true" : q.rec;
      trail.push({ t: "insight", text: `Agent recommended ${answerText(q, rec)}`, by: s.model ?? undefined });
    }
    trail.push({ t: "answer", text, hi: true, by: human });
    if (input.note) trail.push({ t: "insight", text: input.note, hi: true, by: human });

    const alts = (q.options ?? [])
      .filter((o) => !chosen.has(o.k))
      .map((o) => clean({ label: `${o.k} ${o.label}`, why_not: o.cons?.join("; ") || undefined }));

    const t = now();
    const res = this.db
      .prepare(
        `INSERT INTO decisions (project, session_id, question_id, title, choice, why, alts, trail, size, origin, confirmed, human, model, client, ref, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'asked', 1, ?, ?, ?, ?, ?, ?)`,
      )
      .run(s.project, s.id, r.id, q.prompt, text, input.note ?? null, j(alts.length ? alts : undefined), j(trail), q.size, human ?? null, s.model, s.client, s.ref, t, t);
    const id = Number(res.lastInsertRowid);
    if (r.decision_id) {
      this.db.prepare("UPDATE decisions SET status = 'superseded', updated_at = ? WHERE id = ?").run(t, r.decision_id);
      this.db.prepare("UPDATE decisions SET supersedes = ? WHERE id = ?").run(r.decision_id, id);
    }
    this.event("decision.log", did(id), human, { origin: "asked" });
    return id;
  }

  /** Answered questions the agent has not picked up yet. Marks them consumed unless peek. */
  answers(f: { session?: string; project?: string; peek?: boolean; all?: boolean } = {}): { items: Question[]; open: Session[] } {
    const where = ["q.status != 'open'"];
    const args: any[] = [];
    if (!f.all) where.push("q.consumed_at IS NULL");
    if (f.session) (where.push("q.session_id = ?"), args.push(parseId(f.session, "S")));
    if (f.project) (where.push("s.project = ?"), args.push(f.project));
    const rows = this.db
      .prepare(`SELECT q.* FROM questions q JOIN sessions s ON s.id = q.session_id WHERE ${where.join(" AND ")} ORDER BY q.session_id, q.seq`)
      .all(...args) as Row[];
    if (!f.peek && rows.length) {
      const t = now();
      const upd = this.db.prepare("UPDATE questions SET consumed_at = ? WHERE id = ?");
      tx(this.db, () => rows.forEach((r) => upd.run(t, r.id)));
    }
    const open = this.listSessions({ status: "open", project: f.project }).filter((s) => !f.session || s.id === sid(parseId(f.session, "S")!));
    return { items: rows.map((r) => this.toQuestion(r)), open };
  }

  // ---------- decisions ----------
  log(input: LogInT): Decision[] {
    const by = this.actor(input.by);
    const ids = tx(this.db, () => input.decisions.map((d) => this.logOne(d, input.project, by)));
    return ids.map((id) => this.getDecision(did(id)));
  }

  private logOne(d: DecisionInT, defaultProject: string | undefined, by: By): number {
    const t = now();
    const existing = parseId(d.id, "D");
    const sessionId = parseId(d.session, "S") ?? null;
    if (existing) {
      const r = this.db.prepare("SELECT * FROM decisions WHERE id = ?").get(existing) as Row | undefined;
      if (!r) throw new WeighinError(404, `No decision ${d.id}`);
      const trail = d.trail ? [...(pj<TrailT[]>(r.trail) ?? []), ...d.trail] : pj<TrailT[]>(r.trail);
      this.db
        .prepare(
          `UPDATE decisions SET title = ?, choice = ?, why = COALESCE(?, why), alts = COALESCE(?, alts), trail = ?, size = COALESCE(?, size),
             tags = COALESCE(?, tags), updated_at = ? WHERE id = ?`,
        )
        .run(d.title, d.choice, d.why ?? null, j(d.alts), j(trail), d.size ?? null, j(d.tags), t, existing);
      this.event("decision.update", did(existing), by.model ?? by.human);
      return existing;
    }
    const supersedes = parseId(d.supersedes, "D") ?? null;
    const origin = d.origin ?? "chat";
    const res = this.db
      .prepare(
        `INSERT INTO decisions (project, session_id, title, choice, why, alts, trail, tags, size, origin, confirmed, supersedes, human, model, client, ref, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        d.project ?? defaultProject ?? null,
        sessionId,
        d.title,
        d.choice,
        d.why ?? null,
        j(d.alts),
        j(d.trail),
        j(d.tags),
        d.size ?? "moderate",
        origin,
        // A decision made in chat with the human is confirmed; ones the agent saved on its own are not.
        origin === "chat" ? 1 : 0,
        supersedes,
        by.human ?? null,
        by.model ?? null,
        by.client ?? null,
        by.ref ?? null,
        t,
        t,
      );
    const id = Number(res.lastInsertRowid);
    if (supersedes) this.db.prepare("UPDATE decisions SET status = 'superseded', updated_at = ? WHERE id = ?").run(t, supersedes);
    this.event("decision.log", did(id), by.model ?? by.human, { origin });
    return id;
  }

  getDecision(raw: string): Decision {
    const r = this.db.prepare("SELECT * FROM decisions WHERE id = ?").get(parseId(raw, "D")!) as Row | undefined;
    if (!r) throw new WeighinError(404, `No decision ${raw}`);
    return this.toDecision(r);
  }

  /** The full lineage, oldest first. */
  chain(raw: string): Decision[] {
    let cur: Decision | undefined = this.getDecision(raw);
    const back: Decision[] = [];
    while (cur?.supersedes) {
      cur = this.getDecision(cur.supersedes);
      back.unshift(cur);
    }
    const fwd: Decision[] = [];
    cur = this.getDecision(raw);
    while (cur?.superseded_by) {
      cur = this.getDecision(cur.superseded_by);
      fwd.push(cur);
    }
    return [...back, this.getDecision(raw), ...fwd];
  }

  patchDecision(raw: string, p: { confirmed?: boolean; status?: string; size?: ImpactT; tags?: string[]; by?: string }): Decision {
    const id = parseId(raw, "D")!;
    this.getDecision(raw);
    const sets: string[] = [];
    const args: any[] = [];
    if (p.confirmed !== undefined) (sets.push("confirmed = ?"), args.push(p.confirmed ? 1 : 0));
    if (p.status) {
      if (!["active", "superseded", "reverted"].includes(p.status)) throw new WeighinError(400, "Bad status");
      sets.push("status = ?"), args.push(p.status);
    }
    if (p.size) (sets.push("size = ?"), args.push(p.size));
    if (p.tags) (sets.push("tags = ?"), args.push(j(p.tags)));
    if (!sets.length) return this.getDecision(raw);
    sets.push("updated_at = ?");
    args.push(now());
    this.db.prepare(`UPDATE decisions SET ${sets.join(", ")} WHERE id = ?`).run(...args, id);
    this.event("decision.update", did(id), p.by ?? this.opts.defaultHuman, p);
    return this.getDecision(raw);
  }

  listDecisions(f: {
    project?: string;
    q?: string;
    min?: ImpactT;
    origin?: string;
    status?: string;
    ref?: string;
    session?: string;
    model?: string;
    unconfirmed?: boolean;
    limit?: number;
    offset?: number;
  } = {}): Decision[] {
    const where: string[] = [];
    const args: any[] = [];
    if (f.project) (where.push("d.project = ?"), args.push(f.project));
    if (f.origin) (where.push("d.origin = ?"), args.push(f.origin));
    if (f.status && f.status !== "all") (where.push("d.status = ?"), args.push(f.status));
    if (f.ref) (where.push("d.ref = ?"), args.push(f.ref));
    if (f.model) (where.push("d.model = ?"), args.push(f.model));
    if (f.session) (where.push("d.session_id = ?"), args.push(parseId(f.session, "S")));
    if (f.unconfirmed) where.push("d.confirmed = 0");
    if (f.min) {
      const allowed = IMPACTS.slice(sizeRank(f.min));
      where.push(`d.size IN (${allowed.map(() => "?").join(",")})`);
      args.push(...allowed);
    }
    let from = "decisions d";
    if (f.q?.trim()) {
      from = "decisions d JOIN decisions_fts f ON f.rowid = d.id";
      where.push("decisions_fts MATCH ?");
      args.push(ftsQuery(f.q));
    }
    const rows = this.db
      .prepare(`SELECT d.* FROM ${from} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY d.created_at DESC, d.id DESC LIMIT ? OFFSET ?`)
      .all(...args, f.limit ?? 100, f.offset ?? 0) as Row[];
    return rows.map((r) => this.toDecision(r));
  }

  // ---------- captures (pre-compaction safety net) ----------
  capture(input: CaptureInT): Capture {
    const by = this.actor(input.by);
    const r = this.db
      .prepare(
        `INSERT INTO captures (project, trigger, content, human, model, client, ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(input.project ?? null, input.trigger ?? null, input.content, by.human ?? null, by.model ?? null, by.client ?? null, by.ref ?? null, now());
    const id = Number(r.lastInsertRowid);
    this.event("capture.add", `C${id}`, by.client, { trigger: input.trigger, chars: input.content.length });
    this.opts.hooks?.onCapture?.(id);
    return this.getCapture(id);
  }

  captureRow(id: number): Row {
    const r = this.db.prepare("SELECT * FROM captures WHERE id = ?").get(id) as Row | undefined;
    if (!r) throw new WeighinError(404, `No capture C${id}`);
    return r;
  }

  getCapture(id: number): Capture {
    const r = this.captureRow(id);
    return clean({
      id: `C${r.id}`,
      project: r.project,
      trigger: r.trigger,
      status: r.status,
      chars: r.content.length,
      result: pj(r.result),
      error: r.error,
      by: byOf(r),
      created: r.created_at,
      processed_at: r.processed_at,
    }) as Capture;
  }

  listCaptures(f: { status?: string; limit?: number } = {}): Capture[] {
    const rows = this.db
      .prepare(`SELECT id FROM captures ${f.status ? "WHERE status = ?" : ""} ORDER BY id DESC LIMIT ?`)
      .all(...(f.status ? [f.status] : []), f.limit ?? 50) as Row[];
    return rows.map((r) => this.getCapture(r.id));
  }

  finishCapture(id: number, result: { decisions: string[] } | null, error?: string) {
    this.db
      .prepare("UPDATE captures SET status = ?, result = ?, error = ?, processed_at = ? WHERE id = ?")
      .run(error ? "failed" : "processed", j(result), error ?? null, now(), id);
  }

  // ---------- misc ----------
  projects(): { project: string; decisions: number; open: number; last: string }[] {
    return this.db
      .prepare(
        `SELECT project, SUM(d) decisions, SUM(o) open, MAX(last) last FROM (
           SELECT project, COUNT(*) d, 0 o, MAX(created_at) last FROM decisions WHERE project IS NOT NULL AND status = 'active' GROUP BY project
           UNION ALL
           SELECT project, 0, SUM(status = 'open'), MAX(updated_at) FROM sessions WHERE project IS NOT NULL GROUP BY project
         ) GROUP BY project ORDER BY last DESC`,
      )
      .all() as any[];
  }

  events(subject: string): { at: string; actor?: string; kind: string; data?: unknown }[] {
    return (this.db.prepare("SELECT * FROM events WHERE subject = ? ORDER BY id").all(subject) as Row[]).map((r) =>
      clean({ at: r.at, actor: r.actor, kind: r.kind, data: pj(r.data) }),
    );
  }

  stats() {
    const one = (sql: string) => (this.db.prepare(sql).get() as Row).n as number;
    return {
      open_questions: one("SELECT COUNT(*) n FROM questions WHERE status = 'open'"),
      open_sessions: one("SELECT COUNT(*) n FROM sessions WHERE status = 'open'"),
      decisions: one("SELECT COUNT(*) n FROM decisions WHERE status = 'active'"),
      unconfirmed: one("SELECT COUNT(*) n FROM decisions WHERE status = 'active' AND confirmed = 0"),
      pending_captures: one("SELECT COUNT(*) n FROM captures WHERE status = 'pending'"),
    };
  }

  briefData(input: BriefInT) {
    const min = input.min ?? "moderate";
    const limit = input.limit ?? 40;
    const session = input.session ? this.getSession(input.session) : undefined;
    const project = input.project ?? session?.project;
    const decisions = this.listDecisions({
      project,
      q: input.q,
      ref: input.ref,
      session: input.session,
      min: input.session ? undefined : min,
      status: "active",
      limit,
    });
    const hidden =
      input.session || input.q || decisions.length >= limit
        ? 0
        : this.listDecisions({ project, ref: input.ref, status: "active", limit: 1000 }).length - decisions.length;
    const open = session ? (session.status === "open" ? [session] : []) : this.listSessions({ status: "open", project });
    const fresh = this.answers({ project, session: input.session, peek: true }).items;
    return { project, session, decisions, hidden: Math.max(0, hidden), open, fresh, stats: this.stats() };
  }
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function ftsQuery(q: string) {
  return q
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `"${w.replace(/"/g, "")}"*`)
    .join(" ");
}

function validateQuestion(q: QuestionInT) {
  const needsOptions = ["choice", "multi", "rank", "matrix"].includes(q.kind);
  if (needsOptions && (!q.options || q.options.length < 2)) throw new WeighinError(400, `"${q.prompt}": ${q.kind} needs at least 2 options`);
  if (q.kind === "matrix" && (!q.criteria || q.criteria.length < 1)) throw new WeighinError(400, `"${q.prompt}": matrix needs criteria`);
  if (q.kind === "matrix" && q.scores) {
    const keys = new Set(normOptions(q.options)!.map((o) => o.k));
    for (const [k, v] of Object.entries(q.scores)) {
      if (!keys.has(k)) throw new WeighinError(400, `"${q.prompt}": scores key ${k} is not an option key`);
      if (v.length !== q.criteria!.length) throw new WeighinError(400, `"${q.prompt}": scores.${k} needs ${q.criteria!.length} numbers`);
    }
  }
}

function validateAnswer(q: Question, a: unknown) {
  const keys = new Set((q.options ?? []).map((o) => o.k));
  const bad = (m: string) => {
    throw new WeighinError(400, `${q.id}: ${m}`);
  };
  switch (q.kind) {
    case "choice":
      if (!keys.has(String(a))) bad("answer must be an option key");
      break;
    case "multi":
    case "rank":
      if (!Array.isArray(a) || !a.length || a.some((k) => !keys.has(String(k)))) bad("answer must be an array of option keys");
      break;
    case "yesno":
      if (typeof a !== "boolean") bad("answer must be true or false");
      break;
    case "scale": {
      const min = q.scale?.min ?? 1;
      const max = q.scale?.max ?? 5;
      if (typeof a !== "number" || a < min || a > max) bad(`answer must be a number ${min}-${max}`);
      break;
    }
    case "matrix":
      if (!a || typeof a !== "object" || !keys.has(String((a as any).pick))) bad("answer must be { pick: optionKey }");
      break;
    case "text":
      if (typeof a !== "string" || !a.trim()) bad("answer must be text");
      break;
  }
}
