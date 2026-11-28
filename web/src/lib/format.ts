export const cn = (...parts: (string | false | null | undefined | 0)[]) => parts.filter(Boolean).join(" ");

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "short" });

export function ago(iso?: string): string {
  if (!iso) return "";
  const s = (Date.parse(iso) - Date.now()) / 1000;
  const a = Math.abs(s);
  if (a < 45) return "just now";
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (a < 86400 * 7) return rtf.format(Math.round(s / 86400), "day");
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function dateTime(iso?: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return "Today";
  if (dayKey(d) === dayKey(yest)) return "Yesterday";
  const sameYear = d.getFullYear() === today.getFullYear();
  return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

export function groupByDay<T extends { created: string }>(rows: T[]): { label: string; key: string; rows: T[] }[] {
  const out: { label: string; key: string; rows: T[] }[] = [];
  for (const r of rows) {
    const key = dayKey(new Date(r.created));
    const last = out[out.length - 1];
    if (last && last.key === key) last.rows.push(r);
    else out.push({ key, label: dayLabel(r.created), rows: [r] });
  }
  return out;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "claude-opus-5-5" -> "Claude Opus 5.5", "gpt-5.5" -> "GPT 5.5". Falls back to the raw id. */
export function modelName(id?: string): string {
  if (!id) return "";
  const m = id.toLowerCase();
  const parts = m.split(/[-_ ]+/);
  const fam = parts[0];
  const brand: Record<string, string> = { claude: "Claude", gpt: "GPT", gemini: "Gemini", grok: "Grok", o3: "o3", o4: "o4", llama: "Llama", qwen: "Qwen", mistral: "Mistral", deepseek: "DeepSeek" };
  if (!brand[fam]) return id;
  // Keep the id's word order, join adjacent numbers into a version: opus-5-5 -> Opus 5.5
  const out: string[] = [brand[fam]];
  for (const p of parts.slice(1)) {
    const prev = out[out.length - 1];
    if (/^\d+(\.\d+)?$/.test(p) && /^\d+(\.\d+)?$/.test(prev) && !prev.includes(".")) out[out.length - 1] = `${prev}.${p}`;
    else out.push(/^\d/.test(p) ? p : p[0].toUpperCase() + p.slice(1));
  }
  return out.join(" ");
}

export function clientName(id?: string): string {
  if (!id) return "";
  const map: Record<string, string> = { "claude-code": "Claude Code", codex: "Codex", "gemini-cli": "Gemini CLI", grok: "Grok", cursor: "Cursor", web: "Web" };
  return map[id.toLowerCase()] ?? id;
}

export function initials(name?: string): string {
  if (!name) return "?";
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? (p[p.length - 1]?.[0] ?? "") : "")).toUpperCase() || "?";
}
