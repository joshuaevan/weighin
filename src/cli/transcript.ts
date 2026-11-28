// Condense an agent transcript (Claude Code JSONL, Gemini CLI JSON, or plain text) into
// "ROLE: text" lines. Tool output is dropped; tool calls are kept as one-line markers.

const MAX = 300_000;

export function condenseTranscript(raw: string): string {
  const lines: string[] = [];
  const trimmed = raw.trim();
  let records: unknown[] | undefined;

  if (trimmed.startsWith("[") || (trimmed.startsWith("{") && !trimmed.includes("\n{"))) {
    try {
      const parsed = JSON.parse(trimmed);
      records = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.messages) ? parsed.messages : [parsed];
    } catch {}
  }
  if (!records && trimmed.startsWith("{")) {
    records = [];
    for (const l of trimmed.split(/\r?\n/)) {
      try {
        records.push(JSON.parse(l));
      } catch {}
    }
  }
  if (!records) return tail(trimmed);

  for (const r of records) {
    const line = recordToLine(r as any);
    if (line) lines.push(line);
  }
  return tail(lines.join("\n"));
}

function recordToLine(r: any): string | undefined {
  if (!r || typeof r !== "object") return;
  if (r.type === "summary" && r.summary) return `SUMMARY: ${r.summary}`;
  const msg = r.message && typeof r.message === "object" ? r.message : r;
  let role = String(msg.role ?? r.role ?? r.type ?? "").toLowerCase();
  if (role === "model") role = "assistant";
  if (role !== "user" && role !== "assistant") return;
  const parts: string[] = [];
  const content = msg.content ?? msg.parts ?? r.parts ?? msg.text;
  const walk = (c: any) => {
    if (typeof c === "string") parts.push(c);
    else if (Array.isArray(c)) c.forEach(walk);
    else if (c && typeof c === "object") {
      if (c.type === "tool_result" || c.functionResponse) {
        const t = typeof c.content === "string" ? c.content : "";
        if (t && t.length < 240) parts.push(`[result: ${t.replace(/\s+/g, " ")}]`);
      } else if (c.type === "tool_use" || c.functionCall) {
        const name = c.name ?? c.functionCall?.name;
        if (name === "AskUserQuestion" || name === "ask_user") parts.push(`[asked user: ${JSON.stringify(c.input ?? c.functionCall?.args).slice(0, 1500)}]`);
        else parts.push(`[tool ${name}]`);
      } else if (c.type === "thinking") {
        // skip private reasoning
      } else if (typeof c.text === "string") parts.push(c.text);
    }
  };
  walk(content);
  const text = parts.join(" ").replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
  if (!text) return;
  return `${role === "user" ? "USER" : "AGENT"}: ${text.length > 4000 ? text.slice(0, 4000) + " …" : text}`;
}

function tail(s: string) {
  return s.length > MAX ? s.slice(-MAX) : s;
}
