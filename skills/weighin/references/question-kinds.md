# Question kinds

Every question accepts: `prompt` (required), `why`, `impact`, `rec`, `blocking`, `size`, `cat`.
Option keys default to A, B, C... in order. `rec` is an option key for option-based kinds.

| kind | needs | answer the human gives |
|---|---|---|
| `choice` | `options` (2+) | one key: `"B"` |
| `multi` | `options` (2+); `rec` may list several keys, `"A, C"` | keys: `["A","C"]` |
| `rank` | `options` (2+) | all keys in order: `["C","A","B"]` |
| `yesno` | nothing | `true` / `false` |
| `scale` | optional `scale: {min, max, lo, hi}` (default 1-5) | a number |
| `text` | nothing | a string |
| `matrix` | `options`, `criteria`, optional `scores` | `{ "pick": "A", "scores"?: {...}, "weights"?: [...] }` |

Any question can also come back as delegated ("you decide") or skipped.

## List kinds: many items in one question

When the human has to go through many things of the same kind (labels, names, taglines, backlog items, a word list), send them as `items` in one question. Never ask one question per item.

| kind | needs | the human does | answer |
|---|---|---|---|
| `review` | `items` (1-500) | keeps, edits, or rejects each | `{ "1": true, "2": "new text", "3": false, "4": { "reject": "too formal" } }` |
| `bucket` | `items`, `options` (the buckets, 2-12) | puts each in one bucket | `{ "1": "A", "2": "C" }` |
| `rate` | `items`, optional `scale` (default 1-5) | scores each | `{ "1": 4, "2": 2 }` |
| `shortlist` | `items` (2+), optional `pick` (the most they may choose) | picks a few | `["3", "17"]` |
| `duel` | `items` (2-32) | compares two at a time until all are ordered | every key, best first: `["2", "1", "3"]` |

- `items` are strings, or `{ text, note?, alts?, rec?, k? }`. Keys are 1, 2, 3... in order unless you pass `k`.
- `note` says where the item is used or why it is there.
- `alts` (review): replacements the human can take with one tap.
- `rec` (bucket, rate): your own bucket key or score for that item. It is shown as your pick, and they can accept all of yours at once.
- Progress is saved per item, so the question stays open across sittings until they save it.

What comes back from `weighin_answers`:

```
- S14.1 Are these the right labels? → 97 kept, 2 changed, 1 rejected (D52)
  2 "Log out" → "Sign out"
  10 "Purge local data" → "Clear saved games"
  31 "Synergize" → rejected: too corporate
- S14.2 When do we build these? → Now 2, Later 1 (D53)
  A Now (2): 1 "Dark mode"; 3 "Widgets"
  B Later (1): 2 "Offline play"
- S14.3 How strong is each tagline? → 3 rated, average 2.3 (D54)
  3: 1 "Spell to win"; 3 "Play with words"
  1: 2 "Words, but faster"
- S14.4 Which names make the shortlist? → "Lexi", "Quip" (D55)
- S14.5 Which tagline is best? → 1. Spell to win  2. Play with words  3. Words, but faster (D56)
```

A review lists only what changed: everything not listed was kept as written. A reject means they don't want the item; propose something else or drop it, and use the reason if they gave one.

### Reading a list before it is finished

`weighin_answers` with `partial: true` also returns lists the human has started but not saved:

```
In progress. The human is partway through these lists: nothing below is final and any of it can still change.
- S14.1 Are these the right labels? → PARTIAL, not final (37/100 done): 30 kept, 5 changed, 2 rejected
  2 "Log out" → "Sign out"
```

Treat a PARTIAL line as a preview. You may start on work that is cheap to redo, but do not log a decision from it or treat an item as settled until the final answer arrives.

## Example session

```json
{
  "title": "Offline sync for WordBowl",
  "project": "wordbowl-app",
  "col": "Offline mode",
  "context": "Players lose rounds when the phone drops signal mid-turn. I'm adding offline play and need four calls before building.",
  "questions": [
    {
      "kind": "matrix",
      "prompt": "Which local store should hold game state?",
      "why": "Everything else in the sync design hangs on this.",
      "impact": "A is fastest to ship, C gives free conflict handling but adds 400 KB.",
      "options": [
        { "label": "AsyncStorage", "cons": ["no queries"] },
        { "label": "expo-sqlite" },
        { "label": "WatermelonDB", "pros": ["built-in sync"], "cons": ["bundle size"] }
      ],
      "criteria": [{ "label": "ship speed", "weight": 2 }, { "label": "conflict handling" }, { "label": "bundle size" }],
      "scores": { "A": [5, 1, 5], "B": [4, 3, 4], "C": [2, 5, 2] },
      "rec": "B",
      "size": "major",
      "blocking": true,
      "cat": "data-model",
      "cats": ["architecture"]
    },
    {
      "kind": "choice",
      "prompt": "If two phones disagree on the score, who wins?",
      "options": [
        { "label": "Last write wins", "detail": "Simple, occasionally wrong" },
        { "label": "Host phone wins" },
        { "label": "Ask the players" }
      ],
      "rec": "B",
      "size": "moderate"
    },
    { "kind": "yesno", "prompt": "Ship offline mode behind a flag first?", "rec": "true", "size": "minor" },
    { "kind": "rank", "prompt": "Rank what matters most for v1", "options": [{ "label": "No lost rounds" }, { "label": "Instant resume" }, { "label": "Small download" }] },
    {
      "kind": "review",
      "prompt": "Are these the right labels for the offline banner states?",
      "items": ["You're offline", { "text": "Reconnecting", "alts": ["Trying again"] }, { "text": "Sync failed", "note": "Shown in red" }],
      "cat": "naming"
    },
    {
      "kind": "bucket",
      "prompt": "Which of these ship with offline v1?",
      "options": [{ "label": "v1" }, { "label": "Later" }, { "label": "Never" }],
      "items": [{ "text": "Resume a round", "rec": "A" }, { "text": "Offline leaderboards", "rec": "B" }, "Offline chat"]
    }
  ]
}
```

## Example log batch

```json
{
  "project": "wordbowl-app",
  "col": "Offline mode",
  "by": { "model": "claude-opus-5-5", "client": "claude-code" },
  "decisions": [
    {
      "title": "Offline store",
      "choice": "expo-sqlite",
      "why": "Josh weighted ship speed 2x; sqlite scored highest and keeps queries.",
      "alts": [{ "label": "WatermelonDB", "why_not": "400 KB and a sync model we don't need yet" }],
      "trail": [
        { "t": "context", "text": "Rounds lost when signal drops mid-turn" },
        { "t": "evidence", "text": "Weighted matrix: B 73, A 67, C 60" },
        { "t": "answer", "text": "Josh: sqlite, we can add sync later", "hi": true }
      ],
      "size": "major",
      "origin": "chat",
      "cat": "data-model"
    },
    { "title": "Offline queue retry interval", "choice": "Exponential, 2s to 60s", "size": "minor", "origin": "auto", "cat": "api" }
  ]
}
```
