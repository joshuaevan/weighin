import { z } from "zod";
import type { ServerConfig } from "../core/config.ts";
import { AnswerIn, AskIn, BriefIn, CaptureIn, DraftIn, LogIn } from "../core/schema.ts";

const schema = (s: z.ZodType) => z.toJSONSchema(s, { target: "openapi-3.0", unrepresentable: "any" });
const body = (s: z.ZodType) => ({ required: true, content: { "application/json": { schema: schema(s) } } });
const textOk = { description: "OK. Add ?format=text for a compact agent-friendly rendering.", content: { "application/json": {}, "text/plain": {} } };
const q = (name: string, description: string) => ({ name, in: "query", required: false, schema: { type: "string" }, description });

export function openapi(cfg: ServerConfig) {
  return {
    openapi: "3.1.0",
    info: {
      title: "WeighIn",
      version: "0.1.0",
      description: "Decision inbox and decision log for AI agents. The same operations are exposed as MCP tools at /mcp.",
      license: { name: "Apache-2.0", identifier: "Apache-2.0" },
    },
    servers: [{ url: cfg.publicUrl ?? `http://localhost:${cfg.port}` }],
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
    security: cfg.token ? [{ bearer: [] }] : [],
    paths: {
      "/api/sessions": {
        get: { summary: "List sessions", parameters: [q("status", "open|answered|closed"), q("project", "Project slug")], responses: { 200: { description: "OK" } } },
        post: { summary: "Queue questions (new session, or append with session)", requestBody: body(AskIn), responses: { 201: textOk } },
      },
      "/api/sessions/{id}": { get: { summary: "Session with questions", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: textOk } } },
      "/api/questions/{id}/answer": { post: { summary: "Answer a question (id S12.3)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: body(AnswerIn), responses: { 200: { description: "OK" } } } },
      "/api/questions/{id}/draft": { post: { summary: "Save progress on a list question without answering it", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: body(DraftIn), responses: { 200: { description: "OK" } } } },
      "/api/answers": { get: { summary: "Answers not yet read by an agent; marks them read unless peek=1", parameters: [q("session", "S12"), q("project", "slug"), q("peek", "1 to leave unread"), q("partial", "1 to include lists in progress, marked PARTIAL")], responses: { 200: textOk } } },
      "/api/wait": { get: { summary: "Long-poll until a session no longer blocks the agent. 200 with its answers, or 202 if still open after the timeout", parameters: [q("session", "S12 (required)"), q("timeout", "seconds, default 25, max 55"), q("all", "1 to wait for every question, not just blocking ones")], responses: { 200: textOk, 202: { description: "Still waiting" } } } },
      "/api/decisions": {
        get: { summary: "Search decisions", parameters: [q("project", ""), q("q", "full text"), q("min", "minor|moderate|major|critical"), q("origin", "asked|chat|auto|compaction"), q("status", "active|superseded|reverted|all"), q("ref", "agent session ref"), q("unconfirmed", "1")], responses: { 200: { description: "OK" } } },
        post: { summary: "Log decisions (batch)", requestBody: body(LogIn), responses: { 201: textOk } },
      },
      "/api/decisions/{id}": {
        get: { summary: "Decision with trail and lineage", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: textOk } },
        patch: { summary: "Confirm, revert, resize, or retag", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "OK" } } },
      },
      "/api/brief": { get: { summary: "Compact brief for a project or session", parameters: Object.keys(BriefIn.shape).map((k) => q(k, "")), responses: { 200: textOk } } },
      "/api/captures": { post: { summary: "Save a transcript excerpt before compaction; decisions are extracted if a model is configured", requestBody: body(CaptureIn), responses: { 201: { description: "OK" } } } },
    },
  };
}
