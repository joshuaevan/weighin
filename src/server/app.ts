import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { streamSSE } from "hono/streaming";
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

import type { ServerConfig } from "../core/config.ts";
import { openDb } from "../core/db.ts";
import { processCapture } from "../core/extract.ts";
import {
  fmtAnswers,
  fmtAsk,
  fmtBrief,
  fmtDecisionDetail,
  fmtLog,
  fmtSessionDetail,
  fmtWaiting,
} from "../core/format.ts";
import { notifier } from "../core/notify.ts";
import { AnswerIn, AskIn, BriefIn, CaptureIn, DraftIn, IMPACTS, LogIn, type ActorT } from "../core/schema.ts";
import { Store, WeighinError } from "../core/store.ts";
import * as tax from "../core/taxonomy.ts";
import { registerTools, SERVER_INSTRUCTIONS, type Backend } from "../core/tools.ts";
import { openapi } from "./openapi.ts";
import { llmsTxt } from "./llms.ts";

export const VERSION = "0.1.0";
const here = dirname(fileURLToPath(import.meta.url));

export function createApp(cfg: ServerConfig) {
  const listeners = new Set<(kind: string, subject: string) => void>();
  const push = notifier(cfg);
  const store = new Store(openDb(cfg.db), {
    publicUrl: cfg.publicUrl,
    defaultHuman: cfg.human,
    hooks: {
      onChange: (k, s) => listeners.forEach((l) => l(k, s)),
      onSessionOpened: (s, added) =>
        push(`${s.title}`, `${added} question${added === 1 ? "" : "s"} from ${s.by.model ?? s.by.client ?? "an agent"}${s.counts.blocking ? ` (${s.counts.blocking} blocking)` : ""}`, `/s/${s.id.slice(1)}`),
      onSessionAnswered: (s) => push(`Answered: ${s.title}`, `All ${s.counts.total} answered. Tell your agent: weighin answers ${s.id}`, `/s/${s.id.slice(1)}`, "white_check_mark"),
      onCapture: (id) => void processCapture(store, cfg, id),
    },
  });

  // Captures that were saved while no model was configured, or while the server was down.
  if (cfg.llm) for (const c of store.listCaptures({ status: "pending" })) void processCapture(store, cfg, Number(c.id.slice(1)));

  const app = new Hono();
  const tokenHash = cfg.token ? sha(cfg.token) : undefined;

  const authed = (c: Context) => {
    if (!tokenHash) return true;
    const bearer = c.req.header("authorization")?.replace(/^Bearer\s+/i, "");
    if (bearer && safeEq(sha(bearer), tokenHash)) return true;
    const cookie = getCookie(c, "weighin");
    return !!cookie && safeEq(cookie, tokenHash);
  };

  const actorFrom = (c: Context, by?: ActorT): ActorT => ({
    human: by?.human ?? c.req.header("x-weighin-human") ?? undefined,
    model: by?.model ?? c.req.header("x-weighin-model") ?? undefined,
    client: by?.client ?? c.req.header("x-weighin-client") ?? undefined,
    ref: by?.ref ?? c.req.header("x-weighin-ref") ?? undefined,
  });

  app.onError((err, c) => {
    if (err instanceof WeighinError) return c.json({ error: err.message }, err.status as any);
    if (err instanceof tax.TaxonomyError) return c.json({ error: err.message }, 400);
    if (err instanceof z.ZodError) return c.json({ error: "Invalid input", issues: err.issues.slice(0, 10) }, 400);
    if (err instanceof SyntaxError) return c.json({ error: "Body must be JSON" }, 400);
    console.error(err);
    return c.json({ error: "Internal error" }, 500);
  });

  // ---------- public ----------
  app.get("/api/health", (c) => c.json({ ok: true, version: VERSION, auth: !!tokenHash, llm: !!cfg.llm }));
  app.get("/openapi.json", (c) => c.json(openapi(cfg)));
  app.get("/llms.txt", (c) => c.text(llmsTxt(cfg)));

  app.post("/api/login", async (c) => {
    const { token } = z.object({ token: z.string() }).parse(await c.req.json());
    if (!tokenHash) return c.json({ ok: true });
    if (!safeEq(sha(token), tokenHash)) return c.json({ error: "Wrong token" }, 401);
    setCookie(c, "weighin", tokenHash, { httpOnly: true, sameSite: "Lax", secure: c.req.url.startsWith("https"), path: "/", maxAge: 60 * 60 * 24 * 365 });
    return c.json({ ok: true });
  });
  app.post("/api/logout", (c) => {
    deleteCookie(c, "weighin", { path: "/" });
    return c.json({ ok: true });
  });

  app.use("/api/*", async (c, next) => (authed(c) ? next() : c.json({ error: "Unauthorized" }, 401)));
  app.use("/mcp", async (c, next) => (authed(c) ? next() : c.json({ error: "Unauthorized" }, 401)));

  // Long-poll: resolves as soon as the session stops blocking the agent, or when the timeout runs out.
  // An agent harness runs this as a background command, so the wake-up does not depend on the model polling.
  const waitFor = async (id: string, all: boolean, seconds: number, signal?: AbortSignal) => {
    const subject = store.waitState(id, all).session.id;
    if (!store.waitState(id, all).done && seconds > 0)
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          listeners.delete(onChange);
          resolve();
        };
        const onChange = (_kind: string, s: string) => {
          if ((s === subject || s.startsWith(`${subject}.`)) && store.waitState(id, all).done) finish();
        };
        const timer = setTimeout(finish, seconds * 1000);
        listeners.add(onChange);
        signal?.addEventListener("abort", finish);
      });
    const state = store.waitState(id, all);
    return state.done ? { done: true as const, ...store.answers({ session: id }) } : { done: false as const, session: state.session };
  };
  const waitText = (r: Awaited<ReturnType<typeof waitFor>>) => (r.done ? fmtAnswers(r) : fmtWaiting(r.session));

  // ---------- local backend (same logic for REST text mode and MCP) ----------
  const backendFor = (c: Context): Backend => ({
    ask: async (i) => fmtAsk(store.ask({ ...i, by: actorFrom(c, i.by) })),
    answers: async (i) => fmtAnswers(store.answers(i)),
    wait: async (i) => waitText(await waitFor(i.session, !!i.all, Math.min(50, i.timeout ?? 40), c.req.raw.signal)),
    log: async (i) => fmtLog(store.log({ ...i, by: actorFrom(c, i.by) })),
    brief: async (i) => fmtBrief(store, store.briefData(i)),
    get: async (id) =>
      /^d/i.test(id.trim()) ? fmtDecisionDetail(store.getDecision(id), store.chain(id)) : fmtSessionDetail(store.getSession(id)),
  });
  const wantsText = (c: Context) => c.req.query("format") === "text" || (c.req.header("accept") ?? "").startsWith("text/plain");

  // ---------- REST ----------
  app.get("/api/stats", (c) => c.json(store.stats()));
  // ---------- taxonomy: orgs > projects > collections, shared categories ----------
  const changed = (subject: string) => setImmediate(() => listeners.forEach((l) => l("taxonomy.update", subject)));
  app.get("/api/taxonomy", (c) => c.json(tax.taxonomy(store.db)));
  app.get("/api/projects", (c) => c.json(tax.taxonomy(store.db).projects));
  app.patch("/api/projects/:slug", async (c) => {
    const p = z
      .object({ name: z.string().max(120).optional(), color: z.string().max(20).optional(), org: z.string().max(80).nullable().optional(), merge_into: z.string().max(120).optional() })
      .parse(await c.req.json());
    tax.patchProject(store.db, c.req.param("slug"), p);
    changed("projects");
    return c.json(tax.taxonomy(store.db));
  });
  app.post("/api/orgs", async (c) => {
    const o = z.object({ slug: z.string().max(80).optional(), name: z.string().min(1).max(120), color: z.string().max(20).optional() }).parse(await c.req.json());
    const org = tax.upsertOrg(store.db, o);
    changed("orgs");
    return c.json(org, 201);
  });
  app.delete("/api/orgs/:slug", (c) => {
    tax.deleteOrg(store.db, c.req.param("slug"));
    changed("orgs");
    return c.json({ ok: true });
  });
  app.post("/api/categories", async (c) => {
    const p = z.object({ grp: z.string().min(1).max(60), name: z.string().min(1).max(80), sort: z.number().int().optional() }).parse(await c.req.json());
    const cat = tax.addCategory(store.db, p.grp, p.name, p.sort);
    changed("categories");
    return c.json(cat, 201);
  });
  app.patch("/api/categories/:slug", async (c) => {
    const p = z.object({ grp: z.string().max(60).optional(), name: z.string().max(80).optional(), sort: z.number().int().optional() }).parse(await c.req.json());
    tax.patchCategory(store.db, c.req.param("slug"), p);
    changed("categories");
    return c.json({ ok: true });
  });
  app.delete("/api/categories/:slug", (c) => {
    tax.deleteCategory(store.db, c.req.param("slug"));
    changed("categories");
    return c.json({ ok: true });
  });
  app.patch("/api/collections/:id", async (c) => {
    const p = z.object({ name: z.string().min(1).max(120) }).parse(await c.req.json());
    tax.renameCollection(store.db, Number(c.req.param("id")), p.name);
    changed("collections");
    return c.json({ ok: true });
  });

  app.get("/api/sessions", (c) =>
    c.json(
      store.listSessions({
        status: c.req.query("status") || undefined,
        project: c.req.query("project") || undefined,
        org: c.req.query("org") || undefined,
        col: c.req.query("col") || undefined,
      }),
    ),
  );
  app.post("/api/sessions", async (c) => {
    const input = AskIn.parse(await c.req.json());
    const r = store.ask({ ...input, by: actorFrom(c, input.by) });
    return wantsText(c) ? c.text(fmtAsk(r), 201) : c.json(r, 201);
  });
  app.get("/api/sessions/:id", (c) => {
    const s = store.getSession(c.req.param("id"));
    return wantsText(c) ? c.text(fmtSessionDetail(s)) : c.json(s);
  });
  app.patch("/api/sessions/:id", async (c) => {
    const p = z.object({ title: z.string().max(200).optional(), project: z.string().max(120).optional(), col: z.string().max(120).nullable().optional() }).parse(await c.req.json());
    return c.json(store.patchSession(c.req.param("id"), p));
  });
  app.post("/api/sessions/:id/close", (c) => c.json(store.closeSession(c.req.param("id"))));
  app.post("/api/sessions/:id/reopen", (c) => c.json(store.closeSession(c.req.param("id"), "open")));

  app.post("/api/questions/:id/answer", async (c) => {
    const input = AnswerIn.parse(await c.req.json());
    return c.json(store.answer(c.req.param("id"), { ...input, by: input.by ?? c.req.header("x-weighin-human") ?? undefined }));
  });

  // Progress on a list question. No change event: the human saves one of these per item.
  app.post("/api/questions/:id/draft", async (c) => c.json(store.saveDraft(c.req.param("id"), DraftIn.parse(await c.req.json()))));

  app.get("/api/answers", (c) => {
    const r = store.answers({
      session: c.req.query("session") || undefined,
      project: c.req.query("project") || undefined,
      peek: c.req.query("peek") === "1" || c.req.query("peek") === "true",
      partial: c.req.query("partial") === "1" || c.req.query("partial") === "true",
    });
    return wantsText(c) ? c.text(fmtAnswers(r)) : c.json(r);
  });

  // 200 with the answers once the session is answered, 202 while the human is still working on it.
  app.get("/api/wait", async (c) => {
    const id = c.req.query("session");
    if (!id) throw new WeighinError(400, "session is required");
    const seconds = Math.max(0, Math.min(55, Number(c.req.query("timeout") ?? 25) || 0));
    const r = await waitFor(id, c.req.query("all") === "1", seconds, c.req.raw.signal);
    return wantsText(c) ? c.text(waitText(r), r.done ? 200 : 202) : c.json(r, r.done ? 200 : 202);
  });

  app.get("/api/decisions", (c) => {
    const q = c.req.query();
    const min = IMPACTS.includes(q.min as any) ? (q.min as (typeof IMPACTS)[number]) : undefined;
    return c.json(
      store.listDecisions({
        project: q.project || undefined,
        q: q.q || undefined,
        min,
        origin: q.origin || undefined,
        status: q.status || "active",
        ref: q.ref || undefined,
        session: q.session || undefined,
        model: q.model || undefined,
        org: q.org || undefined,
        cat: q.cat || undefined,
        col: q.col || undefined,
        unconfirmed: q.unconfirmed === "1",
        limit: q.limit ? Math.min(500, Number(q.limit)) : 100,
        offset: q.offset ? Number(q.offset) : 0,
      }),
    );
  });
  app.post("/api/decisions", async (c) => {
    const input = LogIn.parse(await c.req.json());
    const r = store.log({ ...input, by: actorFrom(c, input.by) });
    return wantsText(c) ? c.text(fmtLog(r), 201) : c.json(r, 201);
  });
  app.get("/api/decisions/:id", (c) => {
    const id = c.req.param("id");
    const d = store.getDecision(id);
    const chain = store.chain(id);
    return wantsText(c) ? c.text(fmtDecisionDetail(d, chain)) : c.json({ ...d, chain, events: store.events(d.id) });
  });
  app.patch("/api/decisions/:id", async (c) => {
    const p = z
      .object({
        confirmed: z.boolean().optional(),
        status: z.string().optional(),
        size: z.enum(IMPACTS).optional(),
        tags: z.array(z.string()).optional(),
        cat: z.string().max(80).optional(),
        cats: z.array(z.string().max(80)).max(5).optional(),
        col: z.string().max(120).nullable().optional(),
        cat_suggest: z.string().max(200).nullable().optional(),
      })
      .parse(await c.req.json());
    return c.json(store.patchDecision(c.req.param("id"), { ...p, by: c.req.header("x-weighin-human") ?? undefined }));
  });

  app.get("/api/brief", (c) => {
    const q = c.req.query();
    const input = BriefIn.parse({
      project: q.project || undefined,
      session: q.session || undefined,
      q: q.q || undefined,
      ref: q.ref || undefined,
      org: q.org || undefined,
      cat: q.cat || undefined,
      col: q.col || undefined,
      min: q.min || undefined,
      limit: q.limit ? Number(q.limit) : undefined,
    });
    const data = store.briefData(input);
    return wantsText(c) || q.format === "md" ? c.text(fmtBrief(store, data)) : c.json(data);
  });

  app.post("/api/captures", async (c) => {
    const input = CaptureIn.parse(await c.req.json());
    const r = store.capture({ ...input, by: actorFrom(c, input.by) });
    return c.json({ ...r, llm: !!cfg.llm }, 201);
  });
  app.get("/api/captures", (c) => c.json(store.listCaptures({ status: c.req.query("status") || undefined })));
  app.get("/api/captures/:id", (c) => {
    const id = Number(c.req.param("id").replace(/^c/i, ""));
    return c.json({ ...store.getCapture(id), content: store.captureRow(id).content });
  });
  app.post("/api/captures/:id/process", async (c) => {
    const id = Number(c.req.param("id").replace(/^c/i, ""));
    if (!cfg.llm) return c.json({ error: "No extraction model configured (WEIGHIN_LLM_BASE_URL, WEIGHIN_LLM_MODEL)" }, 400);
    store.db.prepare("UPDATE captures SET status = 'pending', error = NULL WHERE id = ?").run(id);
    await processCapture(store, cfg, id);
    return c.json(store.getCapture(id));
  });

  app.get("/api/stream", (c) =>
    streamSSE(c, async (stream) => {
      const send = (kind: string, subject: string) => void stream.writeSSE({ event: "change", data: JSON.stringify({ kind, subject }) });
      listeners.add(send);
      stream.onAbort(() => void listeners.delete(send));
      while (!stream.aborted) {
        await stream.writeSSE({ event: "ping", data: "" });
        await stream.sleep(25_000);
      }
      listeners.delete(send);
    }),
  );

  // ---------- MCP (Streamable HTTP, stateless) ----------
  app.all("/mcp", async (c) => {
    const server = new McpServer({ name: "weighin", version: VERSION }, { instructions: SERVER_INSTRUCTIONS });
    registerTools(server, backendFor(c));
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    const res = await transport.handleRequest(c.req.raw);
    return res;
  });

  // ---------- web app ----------
  const webDir = [join(here, "../web"), join(here, "../../dist/web")].find((d) => existsSync(join(d, "index.html")));
  const types: Record<string, string> = {
    ".js": "text/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".webmanifest": "application/manifest+json",
    ".woff2": "font/woff2",
    ".json": "application/json",
    ".html": "text/html; charset=utf-8",
  };
  app.get("*", (c) => {
    if (!webDir) return c.text("WeighIn API is running. Build the web app with `npm run build`.", 200);
    const path = decodeURIComponent(new URL(c.req.url).pathname);
    const file = join(webDir, path);
    if (path !== "/" && file.startsWith(webDir) && existsSync(file) && extname(file)) {
      const immutable = path.startsWith("/assets/");
      return new Response(readFileSync(file), {
        headers: {
          "content-type": types[extname(file)] ?? "application/octet-stream",
          "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
        },
      });
    }
    return c.html(readFileSync(join(webDir, "index.html"), "utf8"));
  });

  return { app, store };
}

function sha(s: string) {
  return createHash("sha256").update(s).digest("hex");
}
function safeEq(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
