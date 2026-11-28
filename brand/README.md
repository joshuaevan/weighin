# WeighIn brand

Two inputs, one checked decision: the human (cyan) and the agent (violet) meet at the decision (indigo).

| | File |
|---|---|
| Symbol (vector) | [`symbol.svg`](symbol.svg) |
| App icon (vector, full bleed) | [`app-icon.svg`](app-icon.svg), [`app-icon-1024.png`](app-icon-1024.png) |
| Horizontal logo | [`logo-horizontal.png`](logo-horizontal.png) |
| README banner | [`readme-banner.jpg`](readme-banner.jpg) |
| Social preview (1280x640) | [`social-preview.jpg`](social-preview.jpg) |
| Identity guide | [`identity-guide.jpg`](identity-guide.jpg) |
| Terminal logo | [`ascii.txt`](ascii.txt), rendered in color by `src/cli/brand.ts` |

## Palette

| Name | Hex | Terminal (truecolor) | Used for |
|---|---|---|---|
| Cyan | `#00BCEB` | `\x1b[38;2;0;188;235m` | The human side, highlights, headings in the CLI |
| Violet | `#7950F2` | `\x1b[38;2;121;80;242m` | The agent side, the accent color, ids in the CLI, "In" in the wordmark |
| Indigo | `#312E81` | `\x1b[38;2;49;46;129m` | The decision, the dark theme, ink |
| White | `#F8FAFC` | `\x1b[38;2;248;250;252m` | Background in light mode, the check mark |

The highlighter on trail steps is a translucent sweep from cyan to violet.

## Words

- Name: **WeighIn** (capital W and I, one word). The CLI and package are `weighin`.
- Line: *Your agents ask. You weigh in.*
- Secondary: *Human judgment. Agent momentum.*

The CLI only uses color when it's writing to a terminal. It respects `NO_COLOR` and `FORCE_COLOR`, and output read by agents (MCP, hooks, pipes) is always plain.
