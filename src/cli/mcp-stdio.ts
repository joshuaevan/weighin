// stdio MCP server that forwards to a WeighIn server over REST. For clients that only speak stdio,
// or that cannot send auth headers to a remote MCP server.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { clientConfig } from "../core/config.ts";
import { registerTools, SERVER_INSTRUCTIONS, type Backend } from "../core/tools.ts";

export async function runStdioBridge() {
  const cfg = clientConfig();
  const server = new McpServer({ name: "weighin", version: "0.1.0" }, { instructions: SERVER_INSTRUCTIONS });

  const call = async (method: string, path: string, body?: unknown, timeoutMs = 20_000) => {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "text/plain" };
    if (cfg.token) headers.authorization = `Bearer ${cfg.token}`;
    const info = server.server.getClientVersion();
    headers["x-weighin-client"] = cfg.client ?? info?.name ?? "";
    if (cfg.model) headers["x-weighin-model"] = cfg.model;
    if (cfg.human) headers["x-weighin-human"] = cfg.human;
    const res = await fetch(`${cfg.url}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    if (!res.ok) {
      try {
        const j = JSON.parse(text);
        throw new Error(j.error + (j.issues ? `: ${j.issues.map((i: any) => `${i.path?.join(".")} ${i.message}`).join("; ")}` : ""));
      } catch (e) {
        if (e instanceof SyntaxError) throw new Error(`${res.status} ${text.slice(0, 200)}`);
        throw e;
      }
    }
    return text;
  };
  const qs = (o: Record<string, unknown>) => {
    const p = new URLSearchParams({ format: "text" });
    for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== false && v !== "") p.set(k, v === true ? "1" : String(v));
    return `?${p}`;
  };

  const backend: Backend = {
    ask: (i) => call("POST", "/api/sessions?format=text", { project: cfg.project, ...i }),
    answers: (i) => call("GET", `/api/answers${qs(i)}`),
    wait: (i) => call("GET", `/api/wait${qs({ session: i.session, all: i.all, timeout: Math.min(50, i.timeout ?? 40) })}`, undefined, 65_000),
    log: (i) => call("POST", "/api/decisions?format=text", { project: cfg.project, ...i }),
    brief: (i) => call("GET", `/api/brief${qs({ project: cfg.project, ...i })}`),
    get: (id) => call("GET", `/api/${/^d/i.test(id.trim()) ? "decisions" : "sessions"}/${encodeURIComponent(id.trim())}?format=text`),
  };
  registerTools(server, backend);
  await server.connect(new StdioServerTransport());
}
