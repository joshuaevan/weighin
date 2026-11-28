# Question kinds

Every question accepts: `prompt` (required), `why`, `impact`, `rec`, `blocking`, `size`.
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
    { "kind": "rank", "prompt": "Rank what matters most for v1", "options": [{ "label": "No lost rounds" }, { "label": "Instant resume" }, { "label": "Small download" }] }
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
