// MCP tool definitions shared by the HTTP server (/mcp) and the stdio bridge (`weighin mcp`).
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { AskIn, BriefIn, LogIn, type AskInT, type BriefInT, type LogInT } from "./schema.ts";

export type Backend = {
  ask(i: AskInT): Promise<string>;
  answers(i: { session?: string; project?: string; peek?: boolean }): Promise<string>;
  log(i: LogInT): Promise<string>;
  brief(i: BriefInT): Promise<string>;
  get(id: string): Promise<string>;
};

export const SERVER_INSTRUCTIONS = `WeighIn is the human's decision inbox and decision log.
- Several questions, or nothing urgent? Queue them with weighin_ask instead of asking in chat, then keep working on what is unblocked.
- Every settled judgment call goes to weighin_log: origin "chat" if the human decided with you, "auto" if you decided it yourself. Set size honestly.
- Before compaction or at the end of a task, log anything not yet logged.
- Starting work on a project, or resuming? Call weighin_brief first.`;

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

export function registerTools(server: McpServer, backend: Backend) {
  const wrap = <T>(fn: (i: T) => Promise<string>) => async (i: T) => {
    try {
      return text(await fn(i));
    } catch (err) {
      return { ...text(`Error: ${(err as Error).message}`), isError: true };
    }
  };

  server.registerTool(
    "weighin_ask",
    {
      title: "Queue questions for the human",
      description:
        "Queue questions the human answers later on their phone. Kinds: choice, multi, rank, yesno, scale, text, matrix (options scored 1-5 per criterion), review (a long list of items the human keeps, edits, or rejects one by one: use it instead of many questions). Give why, impact, and your rec so they can answer fast. File with project, col (the effort), and cat per question. Returns ids and a link. Do not wait: fetch with weighin_answers later.",
      inputSchema: AskIn.shape,
    },
    wrap((i: AskInT) => backend.ask(i)),
  );

  server.registerTool(
    "weighin_answers",
    {
      title: "Fetch new answers",
      description: "Answers the human has given that you have not read yet. Marks them read unless peek. Delegated means: you decide, then log it.",
      inputSchema: { session: z.string().optional(), project: z.string().optional(), peek: z.boolean().optional() },
      annotations: { idempotentHint: false },
    },
    wrap((i: { session?: string; project?: string; peek?: boolean }) => backend.answers(i)),
  );

  server.registerTool(
    "weighin_log",
    {
      title: "Log decisions",
      description:
        "Record settled decisions, batched. size = blast radius (minor..critical). origin: chat (decided with the human), auto (you decided alone), compaction. Add a short trail with hi on the step that tipped it. File with project, col (the effort), cat (slug from the brief's Categories line; unknown names go to other). Pass id to update, supersedes to replace.",
      inputSchema: LogIn.shape,
    },
    wrap((i: LogInT) => backend.log(i)),
  );

  server.registerTool(
    "weighin_brief",
    {
      title: "Decision brief",
      description: "Compact brief of active decisions, new answers, and open questions. Filter by project, session, org, cat, or col. Ends with the valid category slugs. Call at the start of work or after compaction.",
      inputSchema: BriefIn.shape,
      annotations: { readOnlyHint: true },
    },
    wrap((i: BriefInT) => backend.brief(i)),
  );

  server.registerTool(
    "weighin_get",
    {
      title: "Show a decision or session",
      description: "Full detail for D<n> (choice, rationale, rejected options, trail, lineage) or S<n> (every question and answer).",
      inputSchema: { id: z.string().describe("D12 or S4") },
      annotations: { readOnlyHint: true },
    },
    wrap((i: { id: string }) => backend.get(i.id)),
  );
}
