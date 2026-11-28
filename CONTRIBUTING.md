# Contributing

Thanks for helping. WeighIn is small on purpose, so the bar for new surface area is high and the bar for fixes is low.

## Setup

```sh
npm ci --ignore-scripts
npm run dev        # API + MCP on :7744
npm run dev:web    # web app with hot reload on :5173, proxied to :7744
npm test
npm run typecheck
```

Node 22.13 or newer. There are no native dependencies: storage is `node:sqlite`.

## Ground rules

- **Agent-facing output is a budget.** Anything an MCP tool returns or declares is paid for in tokens on every call. If you add a field, a tool, or a line of output, say what it costs and why it's worth it. `test/core.test.ts` caps the size of the tool schemas.
- **One schema.** Input shapes live in `src/core/schema.ts`. REST, MCP, and OpenAPI are all derived from them. Don't hand-write a second copy.
- **Standards over adapters.** MCP, Agent Skills (`SKILL.md`), OpenAPI, and `llms.txt` cover every major agent. Add a client integration only when a standard can't reach it, for example hooks.
- **Hooks never break the agent.** Hook code swallows its own errors and uses short timeouts.
- Commits: conventional style (`feat:`, `fix:`, `docs:`), subject under 60 characters.

## Where things live

| Path | What |
|---|---|
| `src/core/` | Schema, SQLite store, compact text formatters, MCP tool definitions, capture extraction |
| `src/server/` | Hono app: REST, `/mcp`, `/openapi.json`, `/llms.txt`, static web app |
| `src/cli/` | `weighin` CLI, stdio MCP bridge, hook handlers, transcript condenser |
| `web/` | React app (Vite, Tailwind) |
| `skills/weighin/` | The Agent Skill every client loads |
| `integrations/` | Per-client setup: Claude Code plugin, Codex, Gemini CLI, Grok, Cursor |
