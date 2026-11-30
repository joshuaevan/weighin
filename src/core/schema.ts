import { z } from "zod";

// Shared input schemas. REST, MCP, and the OpenAPI document are all generated from these,
// so field names stay short: every byte here is paid for in agent context.

export const IMPACTS = ["minor", "moderate", "major", "critical"] as const;
export const KINDS = ["choice", "multi", "rank", "yesno", "scale", "text", "matrix", "review", "bucket", "rate", "shortlist", "duel"] as const;
export const ORIGINS = ["asked", "chat", "auto", "compaction"] as const;
export const TRAIL_KINDS = ["context", "option", "question", "answer", "insight", "concern", "evidence", "pivot"] as const;

export const Impact = z.enum(IMPACTS).describe("Blast radius: minor (easy to undo) .. critical (expensive or permanent)");

export const Actor = z
  .object({
    human: z.string().max(80).optional().describe("Person involved, e.g. Josh"),
    model: z.string().max(80).optional().describe("Model id, e.g. claude-opus-5-5, gpt-5.5, gemini-3-pro, grok-5"),
    client: z.string().max(80).optional().describe("Agent client, e.g. claude-code, codex, gemini-cli, grok"),
    ref: z.string().max(200).optional().describe("Agent session id, so a later session can find its own work"),
  })
  .describe("Who was involved");

export const Cat = z.string().max(80).describe("Category slug (see weighin_brief footer); unknown names land in 'other'");
export const Cats = z.array(z.string().max(80)).max(5).describe("Optional secondary categories, weighted below the primary");
export const Col = z.string().max(120).describe("Collection inside the project: the effort this belongs to, e.g. 'Offline mode'");

export const Option = z.object({
  k: z.string().max(8).optional().describe("Key; defaults to A, B, C.."),
  label: z.string().min(1).max(200),
  detail: z.string().max(2000).optional(),
  pros: z.array(z.string().max(300)).max(8).optional(),
  cons: z.array(z.string().max(300)).max(8).optional(),
});

export const Criterion = z.object({
  label: z.string().min(1).max(120),
  weight: z.number().min(0).max(10).optional().describe("Relative weight, default 1"),
});

export const Item = z.union([
  z.string().min(1).max(500),
  z.object({
    k: z.string().min(1).max(12).optional().describe("Key; defaults to 1, 2, 3.."),
    text: z.string().min(1).max(500),
    note: z.string().max(300).optional().describe("Where it is used, or why you chose it"),
    alts: z.array(z.string().min(1).max(500)).max(6).optional().describe("review: replacements the human can tap"),
    rec: z.string().max(40).optional().describe("bucket: your option key. rate: your score"),
  }),
]);

export const QuestionIn = z.object({
  kind: z.enum(KINDS),
  prompt: z.string().min(1).max(500).describe("The question, one sentence"),
  why: z.string().max(1500).optional().describe("Why you need this"),
  impact: z.string().max(1500).optional().describe("What changes depending on the answer"),
  options: z.array(Option).max(12).optional().describe("Required for choice, multi, rank, matrix, bucket (the buckets)"),
  items: z.array(Item).max(500).optional().describe("List kinds (review, bucket, rate, shortlist, duel): the things to go through. Strings, or {text, note, alts, rec}"),
  pick: z.number().int().min(1).max(500).optional().describe("shortlist only: the most they may pick"),
  criteria: z.array(Criterion).max(10).optional().describe("matrix only"),
  scores: z
    .record(z.string(), z.array(z.number()))
    .optional()
    .describe("matrix only: your proposed score per option key, one 1-5 number per criterion"),
  rec: z.string().max(200).optional().describe("Your recommendation: option key (comma-separated keys for multi/rank), or value for yesno/scale/text"),
  scale: z
    .object({ min: z.number(), max: z.number(), lo: z.string().max(40).optional(), hi: z.string().max(40).optional() })
    .optional()
    .describe("scale and rate; default 1-5"),
  blocking: z.boolean().optional().describe("You cannot proceed without this"),
  size: Impact.optional(),
  cat: Cat.optional(),
  cats: Cats.optional(),
});

export const AskIn = z.object({
  session: z.string().optional().describe("Existing session id (S12) to append to; omit to open a new one"),
  title: z.string().max(200).optional().describe("Required for a new session"),
  project: z.string().max(120).optional().describe("Repo or project slug"),
  context: z.string().max(6000).optional().describe("Short blurb a human or a fresh agent needs to answer"),
  col: Col.optional(),
  questions: z.array(QuestionIn).min(1).max(40),
  by: Actor.optional(),
});

export const TrailIn = z.object({
  t: z.enum(TRAIL_KINDS),
  text: z.string().min(1).max(1500),
  hi: z.boolean().optional().describe("Highlight: this step mattered most"),
  by: z.string().max(80).optional(),
});

export const DecisionIn = z.object({
  id: z.string().optional().describe("Existing decision id (D7) to update instead of creating"),
  title: z.string().min(1).max(200).describe("What was being decided"),
  choice: z.string().min(1).max(1000).describe("What was chosen"),
  why: z.string().max(3000).optional().describe("Rationale"),
  alts: z
    .array(z.object({ label: z.string().max(200), why_not: z.string().max(500).optional() }))
    .max(10)
    .optional()
    .describe("Rejected alternatives"),
  trail: z.array(TrailIn).max(30).optional().describe("How you got there, in order"),
  size: Impact.optional(),
  origin: z.enum(ORIGINS).optional().describe("chat (default), auto (you logged it unprompted), compaction"),
  tags: z.array(z.string().max(40)).max(10).optional(),
  supersedes: z.string().optional().describe("Decision id this replaces"),
  cat: Cat.optional(),
  cats: Cats.optional(),
  col: Col.optional(),
  project: z.string().max(120).optional(),
  session: z.string().optional(),
});

export const LogIn = z.object({
  decisions: z.array(DecisionIn).min(1).max(50),
  project: z.string().max(120).optional().describe("Default project for every item"),
  col: Col.optional().describe("Default collection for every item"),
  by: Actor.optional(),
});

export const AnswerIn = z.object({
  answer: z.unknown().optional(),
  note: z.string().max(4000).optional(),
  delegate: z.boolean().optional().describe("Human says: you decide"),
  skip: z.boolean().optional(),
  by: z.string().max(80).optional(),
});

export const DraftIn = z.object({
  items: z
    .record(z.string(), z.union([z.boolean(), z.string().max(500), z.number(), z.object({ reject: z.string().max(300) }), z.null()]))
    .describe("List progress, merged into what is saved: item key -> that kind's per-item value, or null to clear"),
});

export const BriefIn = z.object({
  project: z.string().optional(),
  session: z.string().optional(),
  q: z.string().max(200).optional().describe("Full-text search"),
  ref: z.string().optional().describe("Only items from this agent session ref"),
  org: z.string().optional(),
  cat: z.string().optional().describe("Category slug; primary matches rank above secondary"),
  col: z.string().optional().describe("Collection name (needs project)"),
  min: Impact.optional().describe("Lowest impact to include, default moderate"),
  limit: z.number().int().min(1).max(200).optional(),
});

export const CaptureIn = z.object({
  content: z.string().min(1).max(400_000).describe("Transcript excerpt"),
  trigger: z.string().max(40).optional(),
  project: z.string().max(120).optional(),
  by: Actor.optional(),
});

export type ImpactT = (typeof IMPACTS)[number];
export type KindT = (typeof KINDS)[number];
export type AskInT = z.infer<typeof AskIn>;
export type QuestionInT = z.infer<typeof QuestionIn>;
export type DecisionInT = z.infer<typeof DecisionIn>;
export type LogInT = z.infer<typeof LogIn>;
export type AnswerInT = z.infer<typeof AnswerIn>;
export type DraftInT = z.infer<typeof DraftIn>;
export type BriefInT = z.infer<typeof BriefIn>;
export type CaptureInT = z.infer<typeof CaptureIn>;
export type ActorT = z.infer<typeof Actor>;
export type TrailT = z.infer<typeof TrailIn>;
