// Turns a pre-compaction transcript capture into logged decisions using any
// OpenAI-compatible chat endpoint (OpenAI, Gemini, xAI, OpenRouter, Ollama, LM Studio, vLLM...).
// If no model is configured the capture stays "pending": the raw text is still saved, so nothing is lost.

import type { ServerConfig } from "./config.ts";
import { DecisionIn, type DecisionInT } from "./schema.ts";
import type { Store } from "./store.ts";

const SYSTEM = `You extract decisions from an AI coding agent's transcript before it is compacted.
A decision is a judgment call that was settled: a choice between options, a scope call, a naming or design call, a rule the human set.
Ignore routine steps (ran tests, read a file) and anything still unresolved.
Return JSON only: {"decisions":[{"title":"what was decided, short","choice":"what was chosen","why":"rationale, 1-2 sentences","alts":[{"label":"rejected option","why_not":"short"}],"size":"minor|moderate|major|critical","decided_by":"human|agent|both","trail":[{"t":"context|option|question|answer|insight|concern|evidence|pivot","text":"short","hi":true}],"tags":["optional"]}]}
size is blast radius: minor = trivially reversible, critical = expensive or permanent.
trail is 2-6 steps showing how the decision was reached; set hi on the step that tipped it.
Skip anything already listed under ALREADY LOGGED. Return {"decisions":[]} if there is nothing new.`;

export async function processCapture(store: Store, cfg: ServerConfig, id: number): Promise<void> {
  if (!cfg.llm) return;
  const row = store.captureRow(id);
  if (row.status !== "pending") return;
  try {
    const existing = row.ref ? store.listDecisions({ ref: row.ref, status: "all", limit: 200 }) : [];
    const already = existing.map((d) => `${d.id}: ${d.title} = ${d.choice}`).join("\n") || "(none)";
    const content = row.content.length > 150_000 ? row.content.slice(-150_000) : row.content;
    const res = await fetch(`${cfg.llm.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(cfg.llm.apiKey ? { authorization: `Bearer ${cfg.llm.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: cfg.llm.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `ALREADY LOGGED:\n${already}\n\nTRANSCRIPT:\n${content}` },
        ],
      }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const parsed = parseJson(body.choices?.[0]?.message?.content ?? "");
    const items: DecisionInT[] = [];
    for (const raw of parsed?.decisions ?? []) {
      const ok = DecisionIn.safeParse({ ...(raw as object), origin: "compaction" });
      if (ok.success) items.push(ok.data);
    }
    const logged = items.length
      ? store.log({
          decisions: items,
          project: row.project ?? undefined,
          by: { human: row.human ?? undefined, model: row.model ?? undefined, client: row.client ?? undefined, ref: row.ref ?? undefined },
        })
      : [];
    store.finishCapture(id, { decisions: logged.map((d) => d.id) });
  } catch (err) {
    store.finishCapture(id, null, String((err as Error).message ?? err));
  }
}

function parseJson(s: string): { decisions?: unknown[] } | undefined {
  try {
    return JSON.parse(s);
  } catch {
    const m = s.match(/\{[\s\S]*\}/);
    if (!m) return undefined;
    try {
      return JSON.parse(m[0]);
    } catch {
      return undefined;
    }
  }
}
