---
name: weighin
description: Queue questions for the human in WeighIn and log every judgment call so later sessions can pick it up. Use while brainstorming or planning when you have several questions or nothing urgent, whenever a decision is settled (by the human or by you), before context compaction, and at the start of work to load prior decisions. Commands - "/weighin save", "/weighin ask", "/weighin pull [S12|project]", "/weighin log <decision>".
license: Apache-2.0
metadata:
  author: Josh Holtzclaw
  homepage: https://github.com/joshuaevan/weighin
---

# WeighIn

WeighIn is the human's decision inbox and decision log. You queue questions, they answer on their phone when they have time, and every decision lands in one log that any future session can read.

Tools (MCP server `weighin`): `weighin_ask`, `weighin_answers`, `weighin_wait`, `weighin_log`, `weighin_brief`, `weighin_get`.
No MCP? Use the CLI with the same verbs: `weighin brief`, `weighin answers`, `weighin wait S12`, `weighin get D4`, `weighin log "title" "choice" --size major`, `weighin ask file.json`. Or call REST directly; see `references/rest.md`.

IDs: `S12` session, `S12.3` question, `D47` decision. Always refer to these ids in chat.

## Commands

When the human types one of these (or says it in words), do it:

| Command | Do this |
|---|---|
| `/weighin save` | Log every decision from this conversation that is not logged yet, in one `weighin_log` batch. Reply with the ids. |
| `/weighin ask` | Turn the open questions from the current brainstorm into one `weighin_ask` session. Reply with the link, then keep working on whatever isn't blocked. |
| `/weighin pull [S12 \| project]` | `weighin_answers` and then `weighin_brief` for that scope (default: current repo). Act on the answers. |
| `/weighin log <text>` | Log that one decision now, with `origin: "chat"`. |
| `/weighin` | Short status: `weighin_brief` for the current project. |

## When to ask through WeighIn instead of chat

Use `weighin_ask` when any of these are true:
- you have 3 or more questions
- the questions need thought, research, or a look at options (matrix, ranking)
- the human said they are busy, or will answer later, or the work can continue without the answers

Ask in chat when there is one quick question and you are blocked on it right now.

After asking, do not wait. Work on what the answers don't affect, then call `weighin_answers` when the human says they answered, or at natural checkpoints.

### When you cannot continue without the answer

Do not poll, and do not end your turn hoping to remember. Hand the waiting to your harness:

- With a shell: run `weighin wait S12` as a background command. It blocks until the session's blocking questions are answered (every question if none are marked blocking, or with `--all`), prints the answers, and exits 0. Your harness wakes you when a background command exits, so you resume the moment the human is done. It exits 3 if `--timeout` seconds pass first (default one day).
- Without a shell: call `weighin_wait` with the session id. It holds for up to 50 seconds and returns either the answers or "Still waiting"; call it again.

Mark the questions you are stuck on `blocking: true` so the wait ends as soon as those are answered, not when the whole session is.

## Writing questions that get answered fast

Every question should be answerable in under a minute on a phone.
- `prompt`: one sentence.
- `why`: what you are trying to do and why you can't decide alone.
- `impact`: what changes depending on the answer. Be concrete ("A means a Postgres container on the NAS, B means a hosted DB at $25/mo").
- `rec`: your recommendation. Always give one unless you truly have no basis.
- `size`: the blast radius of this decision (see below). `blocking: true` only if you can't continue without it.
- Prefer `choice` over `text`. Give 2 to 5 options with `pros`/`cons`, one line each.
- Use `matrix` when options trade off across 3 or more criteria: give `criteria` (with `weight`) and your proposed `scores` (1-5 per option per criterion). The human can rescore.
- `rank` for priorities, `yesno` for gates, `scale` for "how much" calls.
- A long list of similar things is one question with `items`, never one question per item: `review` (keep, edit, or reject each: copy, names, labels), `bucket` (sort each into one of your `options`: triage, now/later/never), `rate` (score each), `shortlist` (pick a few of many), `duel` (compare two at a time into a full order, 32 items at most).
- Put shared background in the session `context`, not in every question. Write it so a fresh agent with no memory could understand it.
- Order questions by how much they unblock.

Kinds and exact shapes: `references/question-kinds.md`.

## Logging decisions

Log a decision when a judgment call is settled. A judgment call is any choice someone could reasonably have made differently: architecture, library, naming, scope, UX, copy, process rules, priorities. Do not log routine steps (ran tests, fixed a typo).

Fields:
- `title`: what was being decided. `choice`: what won. `why`: one or two sentences.
- `alts`: rejected options with a short `why_not`. These are the most useful part months later.
- `trail`: 2 to 6 steps showing how you got there (`context`, `option`, `question`, `answer`, `insight`, `concern`, `evidence`, `pivot`). Set `hi: true` on the step that tipped it. Quote the human's actual words in `answer` steps where you can.
- `size`: blast radius
  - `minor`: trivially reversible, local (a variable name, padding)
  - `moderate`: a day or less to undo (a component library, an API shape)
  - `major`: expensive to undo or user visible (database, auth provider, pricing, public naming)
  - `critical`: permanent or risky (data deletion policy, licensing, security model, money)
- `origin`:
  - `chat`: decided with the human in this conversation (counts as confirmed)
  - `auto`: you decided on your own while working. Marked unconfirmed until the human confirms it in the app.
  - `compaction`: saved in a pre-compaction flush
- `supersedes: "D12"` when a decision replaces an earlier one. Never silently contradict a logged decision: supersede it and say why.
- Identity: pass `by: { model, client, human, ref }` the first time if the server can't infer it. `model` is your exact model id, `client` is the agent app (claude-code, codex, gemini-cli, grok, cursor...), `ref` is your session id if you know it.

Batch: one `weighin_log` call with many decisions is cheaper than many calls.

### Filing

Every session and decision is filed three ways. Fill these in yourself; the human corrects them in the app if needed.
- `project`: the repo or product slug (the repo folder name). Projects are created on first use.
- `col`: the collection, meaning the effort this belongs to inside the project ("Offline mode", "Generalising", "Launch"). Reuse an existing name from the brief when one fits. A session's `col` carries over to every decision it produces.
- `cat`: one primary category, as a slug from the `Categories:` line at the end of every `weighin_brief`. The defaults are:
  - `architecture`, `data-model`, `api`, `infra`, `security` (Engineering)
  - `scope`, `ux` (Product)
  - `naming`, `visual` (Brand)
  - `pricing`, `legal` (Business)
  - `process` (Process)
  - `other`
- `cats`: optional secondary categories, weighted below the primary. Use them only when a decision clearly spans two areas.

If nothing fits, pass the name you'd want (`cat: "Accessibility"`). It's filed under `other` with your suggestion attached, and the human can turn it into a real category with one tap. Don't force a bad fit.

Questions take `cat` too, and the decision made from the answer inherits it.

### Auto-saving

Log `auto` decisions as you go, without asking, for anything `moderate` or bigger that you decided on your own. Skip `minor` auto decisions unless the human asked for full logging. Do not narrate each log in chat. A short "(logged D31)" at the end of the message is enough.

## Before compaction

When context is getting long, before you run or suggest `/compact`, and whenever you are told compaction is coming: run the `/weighin save` flow first. Log everything settled since your last save, including `minor` ones, with `origin: "compaction"` for anything you did not already log. Include rejected alternatives. After compaction, call `weighin_brief` with your session `ref` to reload.

Hosts with hooks (Claude Code `PreCompact`, Gemini CLI `PreCompress`) also send the raw transcript to WeighIn as a capture automatically. That is the safety net, not the plan. Your own save is better, because you know what mattered.

## Starting or resuming

At the start of work in a project that uses WeighIn, call `weighin_brief` (it is short). Treat active decisions as constraints. If you need to depart from one, say so and supersede it. To resume a specific brainstorm: `weighin_brief session=S12`, then `weighin_answers session=S12`.

Handling answers:
- `→ you decide`: the human delegated. Decide, then log it with `origin: "auto"` and a `why`.
- `→ skipped`: don't ask again in this session. Pick a sensible default and note it.
- A note that contradicts your recommendation is the most important signal in the answer. Follow it.
- `→ PARTIAL, not final`: a list the human is still working through (only shown with `partial: true`). It can change. Don't log it or treat it as settled.
