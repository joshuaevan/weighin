#!/usr/bin/env node
import { readFileSync, existsSync, mkdirSync, cpSync, writeFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { clientConfig, serverConfig } from "../core/config.ts";
import { condenseTranscript } from "./transcript.ts";
import { colorize, banner, paint, useColor } from "./brand.ts";

const out = (text: string) => console.log(colorize(text));
const help = () =>
  console.log(useColor() ? banner("Your agents ask. You weigh in.") + "\n" + colorize(HELP.slice(HELP.indexOf("\n") + 1)) : HELP);

const HELP = `weighin: your agents ask, you weigh in.

Server
  weighin serve [--port 7744] [--db path]      Run API, MCP (/mcp) and web app
  weighin token                                 Print a new random token

Agent commands (talk to WEIGHIN_URL, default http://localhost:7744)
  weighin brief [--project p] [--session S1] [--q text] [--min minor]
  weighin answers [--session S1] [--project p] [--peek] [--partial]
  weighin wait <S1> [--timeout 3600] [--all]    Block until S1 is answered, then print the answers.
                                                Run it in the background: your harness wakes you when it exits.
  weighin get <D12|S4>
  weighin ask <file.json|->                     Body of weighin_ask
  weighin log <file.json|->                     Body of weighin_log
  weighin log "title" "choice" [--why ..] [--size major] [--origin chat|auto] [--project p]
  weighin capture <transcript|-> [--trigger manual]

Integrations
  weighin mcp                                   stdio MCP bridge to WEIGHIN_URL
  weighin hook <precompact|session-start>       For Claude Code / Gemini CLI hooks (reads hook JSON on stdin)
  weighin install-skill [--to dir]              Copy the Agent Skill to ~/.agents/skills and ~/.claude/skills

Env: WEIGHIN_URL WEIGHIN_TOKEN WEIGHIN_MODEL WEIGHIN_CLIENT WEIGHIN_HUMAN WEIGHIN_PROJECT
`;

function parseArgs(argv: string[]) {
  const pos: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=", 2);
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--")) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}

const str = (v: string | true | undefined) => (typeof v === "string" ? v : undefined);

async function readInput(src: string | undefined): Promise<string> {
  if (!src || src === "-") {
    const chunks: Buffer[] = [];
    for await (const c of process.stdin) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8");
  }
  return readFileSync(src, "utf8");
}

function api() {
  const cfg = clientConfig();
  const headers = (extra: Record<string, string> = {}) => {
    const h: Record<string, string> = { "content-type": "application/json", accept: "text/plain", ...extra };
    if (cfg.token) h.authorization = `Bearer ${cfg.token}`;
    if (cfg.model) h["x-weighin-model"] = cfg.model;
    if (cfg.client) h["x-weighin-client"] = cfg.client;
    if (cfg.human) h["x-weighin-human"] = cfg.human;
    return h;
  };
  const call = async (method: string, path: string, body?: unknown, extra?: Record<string, string>, timeoutMs = 20_000, onResponse?: (res: Response) => void) => {
    const res = await fetch(`${cfg.url}${path}`, {
      method,
      headers: headers(extra),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    onResponse?.(res);
    if (!res.ok) {
      let msg = text;
      try {
        const j = JSON.parse(text);
        msg = j.error + (j.issues ? `: ${j.issues.map((i: any) => `${i.path?.join(".")} ${i.message}`).join("; ")}` : "");
      } catch {}
      throw new Error(`${res.status} ${msg}`);
    }
    return text;
  };
  const qs = (o: Record<string, unknown>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== false && v !== "") p.set(k, v === true ? "1" : String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  return { cfg, call, qs };
}

function project(cwd = process.cwd()) {
  const env = clientConfig().project;
  if (env) return env;
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    if (top) return basename(top);
  } catch {}
  return basename(cwd);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, flags } = parseArgs(rest);

  switch (cmd) {
    case "serve": {
      const { serve } = await import("@hono/node-server");
      const { createApp, VERSION } = await import("../server/app.ts");
      const cfg = serverConfig({
        ...(str(flags.port) ? { port: Number(flags.port) } : {}),
        ...(str(flags.db) ? { db: str(flags.db)! } : {}),
      });
      const { app } = createApp(cfg);
      serve({ fetch: app.fetch, port: cfg.port, hostname: cfg.host }, (info) => {
        if (useColor()) console.log(banner(`v${VERSION}`));
        console.log(`${paint("cyan", "weighin")} ${VERSION} on ${paint("bold", `http://${cfg.host === "0.0.0.0" ? "localhost" : cfg.host}:${info.port}`)}`);
        console.log(`  db ${cfg.db} · auth ${cfg.token ? "token" : "OFF"} · extraction ${cfg.llm ? cfg.llm.model : "off"} · ntfy ${cfg.ntfyUrl ? "on" : "off"}`);
      });
      return;
    }
    case "token":
      console.log(randomBytes(24).toString("base64url"));
      return;
    case "brief": {
      const { call, qs } = api();
      const p = str(flags.project) ?? (flags.session ? undefined : project());
      out(await call("GET", `/api/brief${qs({ project: p, session: flags.session, q: flags.q, min: flags.min, ref: flags.ref, limit: flags.limit, format: "text" })}`));
      return;
    }
    case "answers": {
      const { call, qs } = api();
      out(await call("GET", `/api/answers${qs({ session: flags.session, project: flags.project, peek: flags.peek, partial: flags.partial, format: "text" })}`));
      return;
    }
    case "wait": {
      // Exit 0 with the answers, or 3 if the human has not finished within --timeout seconds (default: one day).
      const { call, qs } = api();
      const id = pos[0] ?? str(flags.session);
      if (!id) throw new Error("usage: weighin wait <S12> [--timeout seconds] [--all]");
      const deadline = Date.now() + Number(str(flags.timeout) ?? 86_400) * 1000;
      let last = "";
      for (;;) {
        const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        let done = false;
        try {
          last = await call("GET", `/api/wait${qs({ session: id, all: flags.all, timeout: Math.min(50, left), format: "text" })}`, undefined, undefined, 70_000, (res) => (done = res.status === 200));
        } catch (err) {
          // A 4xx will not fix itself. Anything else (restart, network blip) is worth riding out.
          if (/^4\d\d /.test((err as Error).message)) throw err;
          await new Promise((r) => setTimeout(r, 5_000));
        }
        if (done) return out(last);
        if (Date.now() >= deadline) {
          out(last || `Still waiting on ${id}.`);
          process.exitCode = 3;
          return;
        }
      }
    }
    case "get": {
      const { call } = api();
      const id = pos[0];
      if (!id) throw new Error("usage: weighin get <D12|S4>");
      out(await call("GET", `/api/${/^d/i.test(id) ? "decisions" : "sessions"}/${id}?format=text`));
      return;
    }
    case "ask": {
      const { call } = api();
      const body = JSON.parse(await readInput(pos[0]));
      body.project ??= project();
      out(await call("POST", "/api/sessions?format=text", body));
      return;
    }
    case "log": {
      const { call } = api();
      let body: any;
      if (pos.length >= 2) {
        body = {
          project: str(flags.project) ?? project(),
          decisions: [
            {
              title: pos[0],
              choice: pos[1],
              why: str(flags.why),
              size: str(flags.size),
              origin: str(flags.origin),
              supersedes: str(flags.supersedes),
              tags: str(flags.tags)?.split(","),
            },
          ],
        };
      } else {
        body = JSON.parse(await readInput(pos[0]));
        body.project ??= project();
      }
      out(await call("POST", "/api/decisions?format=text", body));
      return;
    }
    case "capture": {
      const { call } = api();
      const raw = await readInput(pos[0]);
      const content = condenseTranscript(raw);
      const r = JSON.parse(
        await call("POST", "/api/captures", { content, trigger: str(flags.trigger) ?? "manual", project: str(flags.project) ?? project() }, { accept: "application/json" }),
      );
      console.log(`${r.id} saved (${r.chars} chars).${r.llm ? " Extracting decisions." : " No extraction model on the server; kept as pending."}`);
      return;
    }
    case "mcp": {
      const { runStdioBridge } = await import("./mcp-stdio.ts");
      await runStdioBridge();
      return;
    }
    case "hook":
      await runHook(pos[0]);
      return;
    case "install-skill": {
      const here = dirname(fileURLToPath(import.meta.url));
      const src = [join(here, "../../skills/weighin"), join(here, "../skills/weighin")].find((d) => existsSync(join(d, "SKILL.md")));
      if (!src) throw new Error("skills/weighin not found next to the CLI");
      const targets = str(flags.to)
        ? [str(flags.to)!]
        : // ~/.agents/skills is read by Codex, Gemini/Antigravity and Cursor; ~/.claude/skills by Claude Code, Grok and Cursor.
          [join(homedir(), ".agents", "skills", "weighin"), join(homedir(), ".claude", "skills", "weighin")];
      for (const t of targets) {
        mkdirSync(t, { recursive: true });
        cpSync(src, t, { recursive: true });
        console.log(`skill -> ${t}`);
      }
      if (!targets.length) console.log("No agent config dirs found. Use --to <dir>.");
      return;
    }
    case undefined:
    case "help":
    case "--help":
    case "-h":
      help();
      return;
    case "--version":
    case "version":
      console.log((await import("../server/app.ts")).VERSION);
      return;
    default:
      console.error(`Unknown command "${cmd}".\n`);
      help();
      process.exitCode = 2;
  }
}

// ---------- hooks ----------
// Claude Code: PreCompact (stdout becomes compaction instructions) and SessionStart (source=compact).
// Codex: PreCompact (observe only) and SessionStart (source=compact, additionalContext).
// Gemini / Antigravity CLI: PreCompress (observe only). Grok: PreCompact (observe only, reads ~/.claude hooks).
// A hook must never break the agent: every failure is swallowed, and network calls are short.

type HookInput = {
  session_id?: string;
  sessionId?: string;
  conversation_id?: string;
  transcript_path?: string;
  cwd?: string;
  hook_event_name?: string;
  hookEventName?: string;
  trigger?: string;
  source?: string;
  model?: string;
};

function detectClient(): string | undefined {
  const e = process.env;
  if (e.CLAUDECODE || e.CLAUDE_PROJECT_DIR) return "claude-code";
  if (e.CODEX_HOME || e.CODEX_SANDBOX || e.CODEX_THREAD_ID) return "codex";
  if (e.GEMINI_CLI || e.GEMINI_PROJECT_DIR) return "gemini-cli";
  if (e.GROK_HOME || e.GROK_SESSION_ID) return "grok";
  if (e.CURSOR_TRACE_ID || e.CURSOR_AGENT) return "cursor";
  return undefined;
}

async function runHook(event: string | undefined) {
  let input: HookInput = {};
  try {
    input = JSON.parse((await readInput("-")) || "{}");
  } catch {}
  const name = (event ?? input.hook_event_name ?? input.hookEventName ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const { call, qs, cfg } = api();
  const client = cfg.client ?? detectClient();
  const ref = input.session_id ?? input.sessionId ?? input.conversation_id;
  const model = cfg.model ?? input.model;
  const proj = project(input.cwd ?? process.cwd());
  const by = { client, model, human: cfg.human, ref };

  try {
    if (name === "precompact" || name === "precompress") {
      // 1. Safety net: ship the new part of the transcript to the server.
      if (input.transcript_path && existsSync(input.transcript_path)) {
        const raw = readSince(input.transcript_path);
        const content = raw.trim() ? condenseTranscript(raw) : "";
        if (content.length >= 200) {
          await call("POST", "/api/captures", { content, trigger: input.trigger ?? "auto", project: proj, by }, { accept: "application/json" }, 8_000).catch(() => {});
        }
      }
      // 2. Claude Code only: stdout becomes instructions for the compaction summary.
      if (client === "claude-code" && name === "precompact") {
        const logged = ref
          ? await call("GET", `/api/brief${qs({ ref, min: "minor", limit: 80, format: "text" })}`, undefined, undefined, 4_000).catch(() => "")
          : "";
        const ids = [...logged.matchAll(/^- (D\d+) \w+ · ([^\n]{0,140})/gm)].map((m) => `${m[1]} ${m[2]}`);
        process.stdout.write(
          [
            "WeighIn: in the summary, keep a section named 'Decisions' that lists each settled decision from this conversation in one line.",
            ids.length ? `These are already logged; reference them by id instead of restating them:\n${ids.join("\n")}` : "",
            "Mark every settled decision that is not in that list with [unlogged], including who decided it (human or agent) and its size (minor, moderate, major, critical), so it can be logged right after compaction.",
          ]
            .filter(Boolean)
            .join("\n"),
        );
      }
      return;
    }
    if (name === "sessionstart") {
      const compact = input.source === "compact";
      if (process.env.WEIGHIN_BRIEF_ON_START === "0" && !compact) return;
      const text = await call(
        "GET",
        `/api/brief${qs({ project: proj, ref: compact ? ref : undefined, limit: compact ? 60 : 15, format: "text" })}`,
        undefined,
        undefined,
        4_000,
      );
      const empty = /\n0 decisions\b/.test(text) && !/## (New answers|Waiting)/.test(text);
      if (empty && !compact) return;
      const lead = compact
        ? "Context was just compacted. Decisions from before it are saved in WeighIn (weighin_get D<n> for detail). Log anything marked [unlogged] in the summary now with weighin_log, origin compaction."
        : "WeighIn has prior decisions for this project. Treat them as constraints, or supersede them explicitly with weighin_log.";
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: `${lead}\n${text}` } }));
    }
  } catch {
    // never block the agent
  }
}

/** Read only what was appended since the last capture of this transcript. */
function readSince(path: string): string {
  const stateFile = join(homedir(), ".weighin", "hook-state.json");
  let state: Record<string, number> = {};
  try {
    state = JSON.parse(readFileSync(stateFile, "utf8"));
  } catch {}
  const size = statSync(path).size;
  let from = state[path] ?? 0;
  if (from > size) from = 0;
  const len = size - from;
  const buf = Buffer.alloc(len);
  const fd = openSync(path, "r");
  try {
    readSync(fd, buf, 0, len, from);
  } finally {
    closeSync(fd);
  }
  state[path] = size;
  try {
    mkdirSync(dirname(stateFile), { recursive: true });
    writeFileSync(stateFile, JSON.stringify(state));
  } catch {}
  return buf.toString("utf8");
}

main().catch((err) => {
  console.error(`weighin: ${(err as Error).message}`);
  process.exitCode = 1;
});
