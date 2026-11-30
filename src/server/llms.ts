import type { ServerConfig } from "../core/config.ts";

export function llmsTxt(cfg: ServerConfig) {
  const base = cfg.publicUrl ?? `http://localhost:${cfg.port}`;
  return `# WeighIn

> Decision inbox and decision log for AI agents. Queue questions for the human, read their answers later, and log every judgment call so future sessions can pick it up.

- MCP (Streamable HTTP): ${base}/mcp  (tools: weighin_ask, weighin_answers, weighin_wait, weighin_log, weighin_brief, weighin_get)
- REST: ${base}/openapi.json  (append ?format=text to reads for compact output)
- Auth: ${cfg.token ? "Authorization: Bearer <WEIGHIN_TOKEN>" : "none on this server"}
- Identity headers (optional): X-Weighin-Model, X-Weighin-Client, X-Weighin-Human, X-Weighin-Ref

## Rules of use
- Many or non-urgent questions: weighin_ask, then keep working.
- A long list of similar items is one question (kinds review, bucket, rate, shortlist, duel), never one question per item.
- Blocked on an answer: GET /api/wait?session=S12 long-polls (200 = answers, 202 = still open), or run \`weighin wait S12\` in the background.
- Settled judgment call: weighin_log. origin chat = decided with the human, auto = you decided alone. size = blast radius.
- Before compaction and at the end of a task: log anything not yet logged.
- Starting or resuming: weighin_brief.
- IDs: S12 session, S12.3 question, D47 decision.
`;
}
