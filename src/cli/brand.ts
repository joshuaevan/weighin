// Brand palette and CLI logo. Color is for humans in a terminal only:
// never in MCP responses, hook output, or anything piped to an agent.

export const PALETTE = {
  cyan: [0, 188, 235],
  violet: [121, 80, 242],
  indigo: [49, 46, 129],
  white: [248, 250, 252],
} as const;

type RGB = readonly [number, number, number];
type Name = keyof typeof PALETTE;

export const useColor = (stream: NodeJS.WriteStream = process.stdout) =>
  !process.env.NO_COLOR && (!!process.env.FORCE_COLOR || (!!stream.isTTY && process.env.TERM !== "dumb"));

const ESC = "\x1b[";
const RESET = `${ESC}0m`;
const BOLD = `${ESC}1m`;
const DIM = `${ESC}2m`;
const fg = ([r, g, b]: RGB) => `${ESC}38;2;${r};${g};${b}m`;
const mix = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
// Indigo lifted toward violet so the gem still reads on dark terminals.
const GEM: RGB = mix(PALETTE.indigo, PALETTE.violet, 0.55);

export function paint(color: Name | "dim" | "bold", s: string, on = useColor()) {
  if (!on) return s;
  if (color === "dim") return `${DIM}${s}${RESET}`;
  if (color === "bold") return `${BOLD}${s}${RESET}`;
  return `${fg(PALETTE[color])}${s}${RESET}`;
}

// brand/ascii.txt, trimmed.
const ART = [
  "     ++++++                                 +++++++",
  "  ++++++++++++                           ++++++++++++",
  " ++++++++++++++                         +++++++++++++++",
  "++++++++++++++++                       ++++++++++++++++",
  "++++++++++++++++                       ++++++++++++++++",
  "++++++++++++++++                       ++++++++++++++++",
  " ++++++++++++++                         ++++++++++++++",
  "  ++++++++++++++         -----         ++++++++++++++",
  "    ++++++++++++++     ---------     ++++++++++++++",
  "       ++++++++++++  ------------   ++++++++++++",
  "        +++++++++++++-------------+++++++++++++",
  "         ++++++++++-----------------++++++++++",
  "          +++++++------------+###-----+++++++",
  "           +++++------+#+---###+-------++++",
  "              ++------+######+---------++",
  "                +-------+##+----------+",
  "                  ------------------",
  "                    --------------",
  "                      ----------",
  "                        -------",
];

/** The symbol, colored per column from cyan to violet, gem in indigo, check in white. */
export function logo(on = useColor(), indent = "  "): string {
  const width = Math.max(...ART.map((l) => l.length));
  return ART.map((line) => {
    if (!on) return indent + line;
    let out = indent;
    let last = "";
    for (let x = 0; x < line.length; x++) {
      const ch = line[x];
      const isCheck = ch === "#" || (ch === "+" && (line[x - 1] === "#" || line[x + 1] === "#"));
      let code = "";
      if (isCheck) code = BOLD + fg(PALETTE.white);
      else if (ch === "+") code = fg(mix(PALETTE.cyan, PALETTE.violet, x / (width - 1)));
      else if (ch === "-") code = fg(GEM);
      if (code !== last) out += RESET + code;
      last = code;
      out += ch;
    }
    return out + RESET;
  }).join("\n");
}

export function wordmark(on = useColor()) {
  return on ? `${BOLD}${fg(PALETTE.white)}Weigh${fg(PALETTE.violet)}In${RESET}` : "WeighIn";
}

/** Color ids, headings, and sizes for a human at a terminal. Agents (piped, no TTY) get the text unchanged. */
export function colorize(text: string, on = useColor()): string {
  if (!on) return text;
  return text
    .replace(/^# (.*)$/gm, (_m, t: string) => paint("bold", t, on))
    .replace(/^## (.*)$/gm, (_m, t: string) => paint("cyan", t, on))
    .replace(/^(Server|Agent commands.*|Integrations|Env:)/gm, (m) => paint("cyan", m, on))
    .replace(/\b(S\d+(?:\.\d+)?|D\d+|C\d+)\b/g, (m) => paint("violet", m, on))
    .replace(/\b(major|critical)\b(?= ·)/g, (m) => paint("bold", m, on))
    .replace(/\[[^\]\n]+\]$/gm, (m) => paint("dim", m, on));
}

export function banner(sub: string, on = useColor()) {
  return `\n${logo(on)}\n\n  ${wordmark(on)}  ${paint("dim", sub, on)}\n`;
}
