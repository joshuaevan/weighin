// Mirrors the output shapes in src/core/store.ts. Kept as a copy so the web build
// does not pull server modules (node:sqlite) into its type graph.

export const SIZES = ["minor", "moderate", "major", "critical"] as const;
export const ORIGINS = ["asked", "chat", "auto", "compaction"] as const;
export const TRAIL_KINDS = ["context", "option", "question", "answer", "insight", "concern", "evidence", "pivot"] as const;

export type Size = (typeof SIZES)[number];
export type Origin = (typeof ORIGINS)[number];
export type TrailKind = (typeof TRAIL_KINDS)[number];

export type Option = { k: string; label: string; detail?: string; pros?: string[]; cons?: string[] };
export type Criterion = { label: string; weight?: number };
export type By = { human?: string; model?: string; client?: string; ref?: string };

export type QuestionKind = "choice" | "multi" | "rank" | "yesno" | "scale" | "text" | "matrix" | "review" | "bucket" | "rate" | "shortlist" | "duel";

export type Item = { k: string; text: string; note?: string; alts?: string[]; rec?: string };
/**
 * One entry of a list answer. review: true keeps, a string replaces, false or { reject: why } rejects.
 * bucket: an option key. rate: a number. shortlist: true. duel: true under a "winner>loser" key.
 */
export type Verdict = boolean | string | number | { reject: string };
export type ListDraft = Record<string, Verdict>;

export type Question = {
  id: string;
  session: string;
  seq: number;
  kind: QuestionKind;
  prompt: string;
  why?: string;
  impact?: string;
  options?: Option[];
  items?: Item[];
  criteria?: Criterion[];
  scores?: Record<string, number[]>;
  rec?: string;
  scale?: { min: number; max: number; lo?: string; hi?: string };
  pick?: number;
  blocking: boolean;
  size: Size;
  cat?: string;
  cats?: string[];
  status: "open" | "answered" | "delegated" | "skipped";
  draft?: ListDraft;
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
  collection?: CollectionRef;
  by: By;
  created: string;
  updated: string;
  counts: { total: number; open: number; answered: number; blocking: number };
  questions?: Question[];
};

export type TrailStep = { t: TrailKind; text: string; hi?: boolean; by?: string };

export type Decision = {
  id: string;
  title: string;
  choice: string;
  why?: string;
  alts?: { label: string; why_not?: string }[];
  trail?: TrailStep[];
  size: Size;
  origin: Origin | string;
  confirmed: boolean;
  status: "active" | "superseded" | "reverted";
  supersedes?: string;
  superseded_by?: string;
  tags?: string[];
  cat?: string;
  cats?: string[];
  cat_suggest?: string;
  collection?: CollectionRef;
  project?: string;
  session?: string;
  question?: string;
  by: By;
  created: string;
  updated: string;
};

export type DecisionEvent = { at: string; actor?: string; kind: string; data?: unknown };
export type DecisionDetail = Decision & { chain: Decision[]; events: DecisionEvent[] };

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

export type Stats = {
  open_questions: number;
  open_sessions: number;
  decisions: number;
  unconfirmed: number;
  pending_captures: number;
};

export type CollectionRef = { id: number; name: string };

// GET /api/taxonomy. Nullable fields come straight from SQL.
export type Org = { slug: string; name: string; color?: string | null };
export type Project = { slug: string; name?: string | null; color?: string | null; org?: string | null; decisions: number; open: number; last?: string | null };
export type Category = { slug: string; grp: string; name: string; sort: number; decisions: number };
export type Collection = { id: number; project: string; name: string; decisions: number; sessions: number };
export type Taxonomy = { orgs: Org[]; projects: Project[]; categories: Category[]; collections: Collection[] };

export type MatrixAnswer = { pick: string; scores?: Record<string, number[]>; weights?: number[] };

/** Same formula as matrixTotals in src/core/store.ts: weighted sum over max possible, 0..100. */
export function matrixTotals(
  q: Pick<Question, "options" | "criteria" | "scores">,
  scores: Record<string, number[]> | undefined = q.scores,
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
