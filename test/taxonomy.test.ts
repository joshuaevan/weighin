import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server/app.ts";
import { serverConfig } from "../src/core/config.ts";

const boot = () => createApp(serverConfig({ db: ":memory:", human: "Josh", token: undefined, ntfyUrl: undefined, llm: undefined }));
const send = (method: string, body: unknown) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const post = (b: unknown) => send("POST", b);
const patch = (b: unknown) => send("PATCH", b);

test("categories: primary, secondary, and the 'other' fallback with a suggestion", async () => {
  const { app } = boot();
  const r = await (
    await app.request(
      "/api/decisions",
      post({
        project: "Demo App",
        decisions: [
          { title: "DB", choice: "Postgres", cat: "Data model", cats: ["infra", "Hosting costs"] },
          { title: "Tone", choice: "Plain", cat: "Engineering > Architecture" },
          { title: "Mascot", choice: "Otter", cat: "Mascots" },
        ],
      }),
    )
  ).json();
  assert.equal(r[0].project, "demo-app", "project names are slugged");
  assert.equal(r[0].cat, "data-model");
  assert.deepEqual(r[0].cats, ["infra"]);
  assert.equal(r[0].cat_suggest, "Hosting costs");
  assert.equal(r[1].cat, "architecture");
  assert.equal(r[2].cat, "other");
  assert.equal(r[2].cat_suggest, "Mascots");

  // Filter by category: primary matches rank above secondary matches.
  await app.request("/api/decisions", post({ project: "demo-app", decisions: [{ title: "Deploy", choice: "NAS", cat: "infra" }] }));
  const infra = await (await app.request("/api/decisions?cat=infra")).json();
  assert.deepEqual(infra.map((d: any) => d.title), ["Deploy", "DB"]);

  // Promote the suggestion into a real category, then move the decision.
  assert.equal((await app.request("/api/categories", post({ grp: "Brand", name: "Mascots" }))).status, 201);
  const moved = await (await app.request("/api/decisions/D3", patch({ cat: "mascots" }))).json();
  assert.equal(moved.cat, "mascots");
  assert.equal(moved.cat_suggest, undefined);

  const brief = await (await app.request("/api/brief?project=demo-app&format=text")).text();
  assert.match(brief, /- D1 moderate data-model · DB: Postgres/);
  assert.match(brief, /Categories: .*mascots.*other/);
});

test("collections flow from sessions to the decisions they produce", async () => {
  const { app } = boot();
  const s = await (
    await app.request(
      "/api/sessions",
      post({ title: "Offline", project: "wordbowl", col: "Offline mode", questions: [{ kind: "yesno", prompt: "Ship behind a flag?", cat: "scope" }] }),
    )
  ).json();
  assert.equal(s.session.collection.name, "Offline mode");
  const a = await (await app.request("/api/questions/S1.1/answer", post({ answer: true }))).json();
  const d = await (await app.request(`/api/decisions/${a.decision}`)).json();
  assert.equal(d.collection.name, "Offline mode");
  assert.equal(d.cat, "scope");

  // Logged with session: inherits the collection. Logged with a different-case name: same collection.
  await app.request("/api/decisions", post({ decisions: [{ title: "Retry", choice: "2s-60s", session: "S1" }, { title: "Queue", choice: "SQLite", project: "wordbowl", col: "offline MODE" }] }));
  const inCol = await (await app.request("/api/decisions?project=wordbowl&col=Offline%20mode")).json();
  assert.equal(inCol.length, 3);

  const tax = await (await app.request("/api/taxonomy")).json();
  const col = tax.collections.find((c: any) => c.name === "Offline mode");
  assert.equal(col.decisions, 3);
  assert.equal(col.sessions, 1);
});

test("orgs and project merges", async () => {
  const { app } = boot();
  await app.request("/api/decisions", post({ project: "loadoc", decisions: [{ title: "A", choice: "a" }] }));
  await app.request("/api/decisions", post({ project: "loadoc-app", col: "Generalising", decisions: [{ title: "B", choice: "b" }] }));
  await app.request("/api/decisions", post({ project: "loadoc", col: "generalising", decisions: [{ title: "C", choice: "c" }] }));

  assert.equal((await app.request("/api/orgs", post({ name: "Holtzclaw Family", slug: "hol" }))).status, 201);
  assert.equal((await app.request("/api/projects/loadoc-app", patch({ org: "hol", name: "Loadoc" }))).status, 200);
  assert.equal((await app.request("/api/projects/loadoc", patch({ merge_into: "loadoc-app" }))).status, 200);

  const tax = await (await app.request("/api/taxonomy")).json();
  assert.deepEqual(tax.projects.map((p: any) => p.slug), ["loadoc-app"]);
  assert.equal(tax.collections.filter((c: any) => c.project === "loadoc-app").length, 1, "same-name collections fold together");

  // Writes and reads against the old name land on the merged project.
  const later = await (await app.request("/api/decisions", post({ project: "loadoc", decisions: [{ title: "D", choice: "d" }] }))).json();
  assert.equal(later[0].project, "loadoc-app");
  const byOld = await (await app.request("/api/decisions?project=loadoc")).json();
  assert.equal(byOld.length, 4);
  const byOrg = await (await app.request("/api/decisions?org=hol")).json();
  assert.equal(byOrg.length, 4);

  assert.equal((await app.request("/api/projects/loadoc-app", patch({ org: "nope" }))).status, 400);
});

test("multi recommendations accept several keys", async () => {
  const { app } = boot();
  await app.request(
    "/api/sessions",
    post({ title: "x", questions: [{ kind: "multi", prompt: "Which?", options: [{ label: "a" }, { label: "b" }, { label: "c" }], rec: "A, C" }] }),
  );
  const a = await (await app.request("/api/questions/S1.1/answer", post({ answer: ["A", "C"] }))).json();
  const d = await (await app.request(`/api/decisions/${a.decision}`)).json();
  assert.ok(d.trail.some((t: any) => t.text === "Agent recommended A a, C c"));
});

test("moving a session keeps its collection name; suggestions can be dismissed", async () => {
  const { app } = boot();
  await app.request("/api/sessions", post({ title: "x", project: "a", col: "Launch", questions: [{ kind: "text", prompt: "p" }] }));
  const moved = await (await app.request("/api/sessions/S1", patch({ project: "b" }))).json();
  assert.equal(moved.project, "b");
  assert.equal(moved.collection.name, "Launch");
  const tax = await (await app.request("/api/taxonomy")).json();
  assert.ok(tax.collections.some((c: any) => c.project === "b" && c.name === "Launch"));

  await app.request("/api/decisions", post({ project: "a", decisions: [{ title: "t", choice: "c", cat: "Mascots" }] }));
  const cleared = await (await app.request("/api/decisions/D1", patch({ cat_suggest: null }))).json();
  assert.equal(cleared.cat, "other");
  assert.equal(cleared.cat_suggest, undefined);
});
