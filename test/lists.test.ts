import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server/app.ts";
import { serverConfig } from "../src/core/config.ts";

const boot = () => createApp(serverConfig({ db: ":memory:", human: "Josh", token: undefined, ntfyUrl: undefined, llm: undefined }));
const json = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const ask = async (app: ReturnType<typeof boot>["app"], q: Record<string, unknown>, status = 201) => {
  const r = await app.request("/api/sessions", json({ title: "Lists", project: "demo", questions: [q] }));
  assert.equal(r.status, status, await r.clone().text());
  return status === 201 ? ((await r.json()).added[0] as string) : "";
};
const post = async (app: ReturnType<typeof boot>["app"], path: string, body: unknown) => app.request(path, json(body));
const text = async (app: ReturnType<typeof boot>["app"], path: string) => (await app.request(path)).text();

test("review: a reject can say why", async () => {
  const { app } = boot();
  const id = await ask(app, { kind: "review", prompt: "Labels ok?", items: ["Sign up", "Synergize", "Log in"] });
  const d = await (await post(app, `/api/questions/${id}/draft`, { items: { "2": { reject: " too corporate " }, "3": { reject: "" } } })).json();
  assert.deepEqual(d.draft, { "2": { reject: "too corporate" }, "3": false });

  const a = await (await post(app, `/api/questions/${id}/answer`, { answer: { "1": true, "2": { reject: "too corporate" }, "3": false } })).json();
  assert.equal(a.answer_text, "1 kept, 2 rejected");
  const t = await text(app, "/api/answers?format=text");
  assert.match(t, /2 "Synergize" → rejected: too corporate\n  3 "Log in" → rejected(\n|$)/);
  const dec = await (await app.request(`/api/decisions/${a.decision}`)).json();
  assert.ok(dec.trail.some((s: any) => /rejected: too corporate/.test(s.text)));
});

test("bucket: sort each item into an option", async () => {
  const { app } = boot();
  await ask(app, { kind: "bucket", prompt: "p", items: ["a", "b"] }, 400); // no buckets
  const id = await ask(app, {
    kind: "bucket",
    prompt: "When do we do these?",
    options: [{ label: "Now" }, { label: "Later" }, { label: "Never" }],
    items: ["Dark mode", { text: "Offline", rec: "B" }, "Widgets"],
  });
  assert.equal((await post(app, `/api/questions/${id}/draft`, { items: { "1": "Z" } })).status, 400);
  assert.equal((await post(app, `/api/questions/${id}/answer`, { answer: { "1": "A", "2": "B" } })).status, 400); // 3 missing
  const a = await (await post(app, `/api/questions/${id}/answer`, { answer: { "1": "A", "2": "B", "3": "A" } })).json();
  assert.equal(a.answer_text, "Now 2, Later 1");
  const t = await text(app, "/api/answers?format=text");
  assert.match(t, /→ Now 2, Later 1 \(D1\)\n  A Now \(2\): 1 "Dark mode"; 3 "Widgets"\n  B Later \(1\): 2 "Offline"/);
});

test("rate: score each item", async () => {
  const { app } = boot();
  const id = await ask(app, { kind: "rate", prompt: "How strong?", items: ["a", "b", "c"], scale: { min: 1, max: 3 } });
  assert.equal((await post(app, `/api/questions/${id}/draft`, { items: { "1": 4 } })).status, 400);
  const a = await (await post(app, `/api/questions/${id}/answer`, { answer: { "1": 3, "2": 1, "3": 3 } })).json();
  assert.equal(a.answer_text, "3 rated, average 2.3");
  assert.match(await text(app, "/api/answers?format=text"), /\n  3: 1 "a"; 3 "c"\n  1: 2 "b"/);
});

test("shortlist: pick a few, capped by pick", async () => {
  const { app } = boot();
  const id = await ask(app, { kind: "shortlist", prompt: "Top names?", items: ["Ada", "Bo", "Cy", "Di"], pick: 2 });
  assert.equal((await post(app, `/api/questions/${id}/answer`, { answer: ["1", "2", "3"] })).status, 400);
  assert.equal((await post(app, `/api/questions/${id}/answer`, { answer: [] })).status, 400);
  const a = await (await post(app, `/api/questions/${id}/answer`, { answer: ["4", "2"] })).json();
  assert.deepEqual(a.answer, ["2", "4"]);
  assert.equal(a.answer_text, '"Bo", "Di"');
});

test("duel: pairwise wins are saved, the answer is a full order", async () => {
  const { app } = boot();
  const id = await ask(app, { kind: "duel", prompt: "Best tagline?", items: ["x", "y", "z"] });
  assert.equal((await post(app, `/api/questions/${id}/draft`, { items: { "1>1": true } })).status, 400);
  const d = await (await post(app, `/api/questions/${id}/draft`, { items: { "2>1": true, "3>2": true } })).json();
  assert.deepEqual(d.draft, { "2>1": true, "3>2": true });
  assert.match(await text(app, "/api/answers?format=text&partial=1"), /PARTIAL, not final \(2\/3 comparisons at most\)/);
  assert.equal((await post(app, `/api/questions/${id}/answer`, { answer: ["3", "2"] })).status, 400);
  const a = await (await post(app, `/api/questions/${id}/answer`, { answer: ["3", "2", "1"] })).json();
  assert.equal(a.answer_text, "1. z  2. y  3. x");
});

test("partial reads are opt-in, marked, and never consumed", async () => {
  const { app } = boot();
  const id = await ask(app, { kind: "review", prompt: "Labels ok?", items: ["Sign up", "Log in", "Submit"] });
  await post(app, `/api/questions/${id}/draft`, { items: { "1": true, "2": "Sign in" } });

  assert.doesNotMatch(await text(app, "/api/answers?format=text"), /PARTIAL/);
  for (let i = 0; i < 2; i++) {
    const t = await text(app, "/api/answers?format=text&partial=1");
    assert.match(t, /No new answers\.\nIn progress\. The human is partway through/);
    assert.match(t, /Labels ok\? → PARTIAL, not final \(2\/3 done\): 1 kept, 1 changed\n  2 "Log in" → "Sign in"/);
  }
  const j = await (await app.request("/api/answers?partial=1")).json();
  assert.equal(j.items.length, 0);
  assert.equal(j.partial[0].id, id);
});

test("wait: returns when the blocking questions are answered", async () => {
  const { app } = boot();
  await post(app, "/api/sessions", {
    title: "Gate",
    questions: [
      { kind: "yesno", prompt: "Ship it?", blocking: true },
      { kind: "text", prompt: "Anything else?" },
    ],
  });
  assert.equal((await app.request("/api/wait")).status, 400);
  assert.equal((await app.request("/api/wait?session=S9")).status, 404);

  const idle = await app.request("/api/wait?session=S1&timeout=0&format=text");
  assert.equal(idle.status, 202);
  assert.match(await idle.text(), /Still waiting: S1 "Gate" has 2 open \(1 blocking\)/);

  // The poll is parked when the answer lands, and comes back with it.
  const started = Date.now();
  const pending = app.request("/api/wait?session=S1&timeout=20&format=text");
  setTimeout(() => void post(app, "/api/questions/S1.1/answer", { answer: true }), 50);
  const done = await pending;
  assert.equal(done.status, 200);
  assert.ok(Date.now() - started < 5_000);
  assert.match(await done.text(), /S1\.1 Ship it\? → yes/);

  // One question is still open, so waiting for everything keeps waiting.
  assert.equal((await app.request("/api/wait?session=S1&timeout=0&all=1")).status, 202);
  await post(app, "/api/questions/S1.2/answer", { skip: true });
  assert.equal((await app.request("/api/wait?session=S1&timeout=0&all=1")).status, 200);
});
