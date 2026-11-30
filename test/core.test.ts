import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server/app.ts";
import { serverConfig } from "../src/core/config.ts";

const boot = (over = {}) => createApp(serverConfig({ db: ":memory:", human: "Josh", token: undefined, ntfyUrl: undefined, llm: undefined, ...over }));

const json = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

test("ask, answer, decision, answers consumed once", async () => {
  const { app } = boot();
  const r = await app.request(
    "/api/sessions",
    json(
      {
        title: "Storage",
        project: "demo",
        context: "Picking a DB",
        questions: [
          { kind: "choice", prompt: "Which DB?", options: [{ label: "SQLite", cons: ["single writer"] }, { label: "Postgres" }], rec: "B", size: "major", blocking: true },
          { kind: "text", prompt: "Anything else?" },
        ],
      },
      { "x-weighin-model": "test-model", "x-weighin-client": "test" },
    ),
  );
  assert.equal(r.status, 201);
  const s = await r.json();
  assert.equal(s.session.id, "S1");
  assert.deepEqual(s.added, ["S1.1", "S1.2"]);
  assert.equal(s.session.counts.blocking, 1);

  const bad = await app.request("/api/questions/S1.1/answer", json({ answer: "Z" }));
  assert.equal(bad.status, 400);

  const a = await (await app.request("/api/questions/S1.1/answer", json({ answer: "B", note: "multi device" }))).json();
  assert.equal(a.answer_text, "B Postgres");
  assert.equal(a.decision, "D1");

  const d = await (await app.request("/api/decisions/D1")).json();
  assert.equal(d.choice, "B Postgres");
  assert.equal(d.size, "major");
  assert.equal(d.origin, "asked");
  assert.equal(d.confirmed, true);
  assert.equal(d.by.human, "Josh");
  assert.equal(d.by.model, "test-model");
  assert.ok(d.trail.some((t: any) => t.t === "answer" && t.hi));
  assert.equal(d.alts[0].why_not, "single writer");

  const t1 = await (await app.request("/api/answers?format=text")).text();
  assert.match(t1, /S1\.1 Which DB\? → B Postgres · note: multi device \(D1\)/);
  assert.match(t1, /Still open: S1 1 left/);
  const t2 = await (await app.request("/api/answers?format=text")).text();
  assert.match(t2, /No new answers/);

  await app.request("/api/questions/S1.2/answer", json({ answer: "nope" }));
  const sess = await (await app.request("/api/sessions/S1")).json();
  assert.equal(sess.status, "answered");

  // Changing an answer supersedes the old decision
  const a2 = await (await app.request("/api/questions/S1.1/answer", json({ answer: "A" }))).json();
  assert.equal(a2.decision, "D2");
  const old = await (await app.request("/api/decisions/D1")).json();
  assert.equal(old.status, "superseded");
  assert.equal(old.superseded_by, "D2");
});

test("log, supersede, search, brief, matrix", async () => {
  const { app } = boot();
  const log = await app.request(
    "/api/decisions?format=text",
    json({
      project: "demo",
      by: { model: "m1", client: "cli", ref: "sess-1" },
      decisions: [
        { title: "Auth provider", choice: "Clerk", why: "fast setup", size: "major", trail: [{ t: "insight", text: "Expo support", hi: true }] },
        { title: "Button radius", choice: "8px", size: "minor", origin: "auto" },
      ],
    }),
  );
  assert.equal(await log.text(), "Logged D1 major, D2 minor.");
  const sup = await (await app.request("/api/decisions", json({ project: "demo", decisions: [{ title: "Auth provider", choice: "Better Auth", supersedes: "D1" }] }))).json();
  assert.equal(sup[0].supersedes, "D1");

  const auto = await (await app.request("/api/decisions/D2")).json();
  assert.equal(auto.confirmed, false);

  const hits = await (await app.request("/api/decisions?q=clerk&status=all")).json();
  assert.equal(hits.length, 1);

  const brief = await (await app.request("/api/brief?project=demo&format=text")).text();
  assert.match(brief, /D3 moderate · Auth provider: Better Auth/);
  assert.doesNotMatch(brief, /D1 /); // superseded
  assert.doesNotMatch(brief, /Button radius/); // minor hidden by default
  assert.match(brief, /1 minor hidden/);

  const m = await (
    await app.request(
      "/api/sessions",
      json({
        title: "Hosting",
        questions: [
          {
            kind: "matrix",
            prompt: "Where to host?",
            options: [{ label: "NAS" }, { label: "Vercel" }],
            criteria: [{ label: "cost", weight: 2 }, { label: "ops" }],
            scores: { A: [5, 2], B: [2, 5] },
          },
        ],
      }),
    )
  ).json();
  const ans = await (await app.request(`/api/questions/${m.added[0]}/answer`, json({ answer: { pick: "A" } }))).json();
  assert.equal(ans.answer_text, "A NAS");
  const dm = await (await app.request(`/api/decisions/${ans.decision}`)).json();
  assert.ok(dm.trail.some((t: any) => t.t === "evidence" && /A 80, B 60/.test(t.text)));
});

test("matrix scores must match criteria", async () => {
  const { app } = boot();
  const r = await app.request(
    "/api/sessions",
    json({ title: "x", questions: [{ kind: "matrix", prompt: "p", options: [{ label: "a" }, { label: "b" }], criteria: [{ label: "c" }], scores: { A: [1, 2] } }] }),
  );
  assert.equal(r.status, 400);
});

test("token auth guards api and mcp", async () => {
  const { app } = boot({ token: "secret" });
  assert.equal((await app.request("/api/stats")).status, 401);
  assert.equal((await app.request("/api/health")).status, 200);
  assert.equal((await app.request("/api/stats", { headers: { authorization: "Bearer secret" } })).status, 200);
  const login = await app.request("/api/login", json({ token: "secret" }));
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  assert.equal((await app.request("/api/stats", { headers: { cookie } })).status, 200);
  assert.equal((await app.request("/mcp", json({}))).status, 401);
});

test("mcp tools over streamable http", async () => {
  const { app } = boot();
  const rpc = async (method: string, params: unknown, id = 1) => {
    const r = await app.request("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-weighin-model": "gpt-x" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    return r.json();
  };
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(init.result.serverInfo.name, "weighin");
  assert.match(init.result.instructions, /decision inbox/);
  const list = await rpc("tools/list", {}, 2);
  assert.deepEqual(
    list.result.tools.map((t: any) => t.name).sort(),
    ["weighin_answers", "weighin_ask", "weighin_brief", "weighin_get", "weighin_log", "weighin_wait"],
  );
  const toolsBytes = JSON.stringify(list.result.tools).length;
  assert.ok(toolsBytes < 12_000, `tool schemas are ${toolsBytes} bytes`);

  const logged = await rpc("tools/call", { name: "weighin_log", arguments: { project: "p", decisions: [{ title: "Name", choice: "WeighIn", size: "major" }] } }, 3);
  assert.equal(logged.result.content[0].text, "Logged D1 major.");
  const got = await rpc("tools/call", { name: "weighin_get", arguments: { id: "D1" } }, 4);
  assert.match(got.result.content[0].text, /gpt-x/);
  const err = await rpc("tools/call", { name: "weighin_get", arguments: { id: "D99" } }, 5);
  assert.equal(err.result.isError, true);
});

test("review: keep, edit, or reject each item in a list", async () => {
  const { app } = boot();
  const none = await app.request("/api/sessions", json({ title: "x", questions: [{ kind: "review", prompt: "p" }] }));
  assert.equal(none.status, 400);

  const r = await (
    await app.request(
      "/api/sessions",
      json({
        title: "Button copy",
        project: "demo",
        questions: [{ kind: "review", prompt: "Are these labels right?", items: ["Sign up", { text: "Log in", alts: ["Sign in"] }, "Submit", { k: "x", text: "Nope" }] }],
      }),
    )
  ).json();
  const id = r.added[0];

  // Progress is saved without answering, merges, and can be cleared.
  const d1 = await (await app.request(`/api/questions/${id}/draft`, json({ items: { "1": true, "2": "Sign in", "3": false } }))).json();
  assert.deepEqual(d1.draft, { "1": true, "2": "Sign in", "3": false });
  assert.equal(d1.status, "open");
  const d2 = await (await app.request(`/api/questions/${id}/draft`, json({ items: { "3": null, x: " Nope " } }))).json();
  assert.deepEqual(d2.draft, { "1": true, "2": "Sign in", x: true });
  assert.equal((await app.request(`/api/questions/${id}/draft`, json({ items: { "9": true } }))).status, 400);
  assert.match(await (await app.request("/api/sessions/S1?format=text")).text(), /PARTIAL, not final \(3\/4 done\): 2 kept, 1 changed/);

  // The final answer needs a verdict for every item.
  assert.equal((await app.request(`/api/questions/${id}/answer`, json({ answer: { "1": true } }))).status, 400);
  const a = await (await app.request(`/api/questions/${id}/answer`, json({ answer: { "1": true, "2": "Sign in", "3": "Submit", x: false } }))).json();
  assert.equal(a.answer_text, "2 kept, 1 changed, 1 rejected");
  assert.deepEqual(a.answer, { "1": true, "2": "Sign in", "3": true, x: false });
  assert.equal(a.draft, undefined);

  // The agent only reads what changed.
  const t = await (await app.request("/api/answers?format=text")).text();
  assert.match(t, /Are these labels right\? → 2 kept, 1 changed, 1 rejected \(D1\)\n  2 "Log in" → "Sign in"\n  x "Nope" → rejected/);
  assert.doesNotMatch(t, /Sign up/);

  const d = await (await app.request("/api/decisions/D1")).json();
  assert.equal(d.choice, "2 kept, 1 changed, 1 rejected");
  assert.ok(d.trail.some((s: any) => /2 "Log in" → "Sign in"; x "Nope" → rejected/.test(s.text)));
});
