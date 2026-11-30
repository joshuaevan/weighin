# REST fallback

Base URL is `$WEIGHIN_URL`. Send `Authorization: Bearer $WEIGHIN_TOKEN` if the server has a token.
Add `?format=text` to get the same compact output the MCP tools return.
Identity headers (optional): `X-Weighin-Model`, `X-Weighin-Client`, `X-Weighin-Human`, `X-Weighin-Ref`.

| Tool | Request |
|---|---|
| weighin_ask | `POST /api/sessions?format=text` body = ask input |
| weighin_answers | `GET /api/answers?format=text&session=S12` (`&peek=1` to leave unread, `&partial=1` to include lists in progress) |
| weighin_wait | `GET /api/wait?format=text&session=S12&timeout=50` (200 with the answers, 202 if still open; `&all=1` to wait for every question) |
| weighin_log | `POST /api/decisions?format=text` body = `{ "decisions": [...] }` |
| weighin_brief | `GET /api/brief?format=text&project=my-repo` |
| weighin_get | `GET /api/decisions/D4?format=text` or `GET /api/sessions/S12?format=text` |

```sh
curl -s "$WEIGHIN_URL/api/brief?format=text&project=my-repo" -H "Authorization: Bearer $WEIGHIN_TOKEN"
```

Full schema: `GET /openapi.json`. Summary for agents: `GET /llms.txt`.
