# Security

WeighIn stores decisions and, if you enable compaction capture, transcript excerpts from your agent sessions. Treat a WeighIn server like any other place your source context lives.

- Always set `WEIGHIN_TOKEN` on a server other machines can reach. Without it the API, MCP endpoint, and web app are open.
- Prefer a private network (Tailscale, WireGuard, a LAN) over the public internet. If you do expose it, put it behind HTTPS.
- Captures are sent to `WEIGHIN_LLM_BASE_URL` for extraction. Point that at a provider you're comfortable sending transcripts to, or at a local model.

Report vulnerabilities privately through GitHub's "Report a vulnerability" on this repository, not in a public issue.
