# Connecting agents

Every client needs the same three things:

1. **The MCP server.** Use `http(s)://<host>/mcp` with `Authorization: Bearer $WEIGHIN_TOKEN`. If a client can't do remote MCP, `weighin mcp` runs a stdio bridge.
2. **The skill.** Run `npx weighin install-skill`. It copies `skills/weighin` to `~/.agents/skills/` and `~/.claude/skills/`, and between them those two folders cover every client below.
3. **Hooks, where the client has them**, for compaction. Install the CLI once with `npm i -g weighin` so hooks start fast.

Set these in your shell profile:

```sh
export WEIGHIN_URL=https://decisions.example.dev
export WEIGHIN_TOKEN=...            # from `weighin token` on the server
export WEIGHIN_HUMAN=Josh           # recorded on decisions you make
```

What each client can do with compaction:

| Client | Before compaction | After compaction |
|---|---|---|
| Claude Code | Transcript capture, **plus instructions written into the summary** (keep decision ids, mark unlogged ones) | Brief injected (`SessionStart` source `compact`) |
| Codex | Transcript capture (observe only) | Brief injected (`SessionStart` source `compact`) |
| Gemini / Antigravity CLI | Transcript capture (`PreCompress`, observe only) | Skill only |
| Cursor | Transcript capture (`preCompact`, observe only) | Skill only |
| Grok | Observe only, no transcript path | Skill only |

In every client the skill tells the agent to run `/weighin save` before it compacts, so the hooks are a backstop.

---

## Claude Code

This repo is a plugin marketplace that ships the MCP server, the skill, and both hooks together:

```
/plugin marketplace add joshuaevan/weighin
/plugin install weighin@weighin
```

To set it up by hand instead:

```sh
claude mcp add --transport http weighin "$WEIGHIN_URL/mcp" --header "Authorization: Bearer $WEIGHIN_TOKEN" --scope user
npx weighin install-skill
```

and copy the hooks from [`../hooks/hooks.json`](../hooks/hooks.json) into `~/.claude/settings.json`.

## Codex

`~/.codex/config.toml`:

```toml
[mcp_servers.weighin]
url = "https://decisions.example.dev/mcp"
bearer_token_env_var = "WEIGHIN_TOKEN"
http_headers = { "X-Weighin-Client" = "codex" }
```

`~/.codex/hooks.json`:

```json
{
  "hooks": {
    "PreCompact": [{ "hooks": [{ "type": "command", "command": "weighin hook precompact", "timeout": 20 }] }],
    "SessionStart": [{ "matcher": "startup|resume|compact", "hooks": [{ "type": "command", "command": "weighin hook session-start", "timeout": 10 }] }]
  }
}
```

Codex reads skills from `~/.agents/skills`. Invoke the skill with `$weighin` or pick it from `/skills`.

## Gemini CLI / Antigravity CLI

`~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "weighin": {
      "httpUrl": "https://decisions.example.dev/mcp",
      "headers": { "Authorization": "Bearer YOUR_TOKEN", "X-Weighin-Client": "gemini-cli" }
    }
  },
  "hooks": {
    "PreCompress": [{ "hooks": [{ "type": "command", "command": "weighin hook precompress" }] }]
  }
}
```

Use `httpUrl`, not `url` (`url` means SSE). Skills load from `~/.agents/skills`.

## Cursor

`~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "weighin": {
      "url": "https://decisions.example.dev/mcp",
      "headers": { "Authorization": "Bearer ${env:WEIGHIN_TOKEN}", "X-Weighin-Client": "cursor" }
    }
  }
}
```

`~/.cursor/hooks.json`:

```json
{ "version": 1, "hooks": { "preCompact": [{ "command": "weighin hook precompact" }] } }
```

## Grok

`~/.grok/config.toml`:

```toml
[mcp_servers.weighin]
url = "${WEIGHIN_URL}/mcp"
headers = { "Authorization" = "Bearer ${WEIGHIN_TOKEN}", "X-Weighin-Client" = "grok" }
```

Grok loads skills from `~/.claude/skills` and reads hooks from `~/.claude/settings.json` too, so the Claude Code setup covers it.

## Anything else

- **stdio MCP:** command `npx`, args `["-y", "weighin", "mcp"]`, env `WEIGHIN_URL` and `WEIGHIN_TOKEN`.
- **No MCP at all:** the CLI (`weighin brief`, `weighin log ...`) or REST with `?format=text`. See `GET /llms.txt` on your server.
- **Identity:** send `X-Weighin-Model` with the exact model id when the client lets you set headers, or have the agent pass `by.model` on its first call. The skill asks agents to do that.
