import { useMemo, useState } from "react";
import { Check, Minus, Plus, RotateCcw } from "lucide-react";
import { cn } from "../lib/format";
import { matrixTotals } from "../lib/types";
import { defaultScores, defaultWeights, RecTag, recKeys, winnerOf, type InputProps, type MatrixDraft } from "./shared";

/**
 * Options are columns and criteria are rows, which keeps a typical 3 x 4 matrix inside a
 * phone screen. Tap a cell to rescore it, tap a criterion to change its weight.
 * Totals use the same formula as matrixTotals on the server.
 */
export function MatrixInput({ q, value, onChange }: InputProps<MatrixDraft>) {
  const opts = q.options ?? [];
  const crit = q.criteria ?? [];
  const rec = recKeys(q)[0];
  const agentScores = useMemo(() => defaultScores(q), [q]);
  const agentWeights = useMemo(() => defaultWeights(q), [q]);
  const [sel, setSel] = useState<{ o?: string; c: number } | null>(null);

  const totals = matrixTotals(q, value.scores, value.weights);
  const winner = winnerOf(totals);
  const changed =
    value.weights.some((w, i) => w !== agentWeights[i]) ||
    opts.some((o) => (value.scores[o.k] ?? []).some((s, i) => s !== agentScores[o.k]?.[i]));

  const setScore = (o: string, c: number, n: number) => {
    const row = [...(value.scores[o] ?? [])];
    row[c] = n;
    onChange({ ...value, scores: { ...value.scores, [o]: row } });
  };
  const setWeight = (c: number, w: number) => {
    const weights = [...value.weights];
    weights[c] = Math.max(0, Math.min(10, w));
    onChange({ ...value, weights });
  };
  const reset = () => onChange({ ...value, scores: defaultScores(q), weights: defaultWeights(q) });

  const selOpt = sel?.o ? opts.find((o) => o.k === sel.o) : undefined;
  const selCrit = sel ? crit[sel.c] : undefined;

  return (
    <div className="space-y-3">
      <div className="-mx-1 overflow-x-auto px-1 pb-1" data-noswipe>
        <table className="w-full min-w-max border-separate border-spacing-0 overflow-hidden rounded-2xl border border-line-2 bg-surface text-[14px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-[1] border-b border-line bg-surface px-3 py-2.5 text-left text-[12px] font-medium text-ink-3">
                Criterion <span className="font-normal">· weight</span>
              </th>
              {opts.map((o) => (
                <th key={o.k} scope="col" className={cn("border-b border-l border-line px-2 py-2.5 text-center align-bottom", winner === o.k && "bg-hl-soft")}>
                  <div className="mx-auto max-w-[96px]">
                    <div className="text-[12px] font-semibold text-ink-3">{o.k}</div>
                    <div className="line-clamp-2 text-[13px] leading-tight font-semibold text-ink" title={o.label}>
                      {o.label}
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {crit.map((c, ci) => {
              const rowSel = sel?.c === ci;
              return (
                <tr key={ci}>
                  <th scope="row" className={cn("sticky left-0 z-[1] border-b border-line bg-surface p-0 text-left font-normal", rowSel && "bg-surface-2")}>
                    <button
                      type="button"
                      onClick={() => setSel(rowSel && !sel?.o ? null : { c: ci })}
                      className="flex min-h-12 w-full max-w-[150px] items-center gap-2 px-3 text-left"
                      aria-label={`${c.label}, weight ${value.weights[ci]}. Change weight`}
                    >
                      <span className="line-clamp-2 flex-1 text-[13px] leading-tight font-medium text-ink">{c.label}</span>
                      <span
                        className={cn(
                          "tabular shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                          value.weights[ci] !== agentWeights[ci] ? "bg-accent-soft text-accent" : "bg-surface-2 text-ink-3",
                        )}
                      >
                        ×{value.weights[ci]}
                      </span>
                    </button>
                  </th>
                  {opts.map((o) => {
                    const s = value.scores[o.k]?.[ci] ?? 0;
                    const edited = s !== agentScores[o.k]?.[ci];
                    const on = sel?.o === o.k && sel.c === ci;
                    return (
                      <td key={o.k} className={cn("border-b border-l border-line p-0 text-center", winner === o.k && "bg-hl-soft")}>
                        <button
                          type="button"
                          onClick={() => setSel(on ? null : { o: o.k, c: ci })}
                          aria-label={`${o.label}, ${c.label}: ${s || "no score"}. Change`}
                          className={cn(
                            "relative mx-auto grid min-h-12 w-full min-w-14 place-items-center transition-colors",
                            on ? "bg-accent-soft" : "hover:bg-surface-2",
                          )}
                        >
                          <ScoreDots n={s} />
                          {edited ? <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-accent" aria-hidden /> : null}
                          {on ? <span className="pointer-events-none absolute inset-0.5 rounded-lg ring-2 ring-accent" aria-hidden /> : null}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            <tr>
              <th scope="row" className="sticky left-0 z-[1] bg-surface-2 px-3 py-3 text-left text-[12px] font-semibold tracking-wide text-ink-2 uppercase">
                Weighted
              </th>
              {opts.map((o) => (
                <td key={o.k} className="border-l border-line bg-surface-2 px-2 py-3 text-center">
                  <span className={cn("tabular text-[17px] font-semibold", winner === o.k ? "marker text-ink" : "text-ink-2")}>{totals[o.k]}</span>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* editor for the selected cell or criterion */}
      {sel && selCrit ? (
        <div className="fade-in rounded-2xl border border-line-2 bg-bg-elev p-3.5" data-noswipe>
          {selOpt ? (
            <>
              <div className="mb-2 text-[13px] text-ink-2">
                <span className="font-semibold text-ink">{selOpt.label}</span> on {selCrit.label}
              </div>
              <div role="radiogroup" aria-label="Score" className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => {
                  const cur = value.scores[selOpt.k]?.[sel.c] ?? 0;
                  const agent = agentScores[selOpt.k]?.[sel.c];
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={cur === n}
                      onClick={() => setScore(selOpt.k, sel.c, n)}
                      className={cn(
                        "tabular relative min-h-12 flex-1 rounded-xl border text-[16px] font-semibold transition-colors",
                        cur === n ? "border-accent bg-accent text-accent-ink" : "border-line-2 bg-surface text-ink-2",
                      )}
                    >
                      {n}
                      {agent === n && cur !== n ? <span className="absolute inset-x-3 bottom-1.5 h-1 rounded-full bg-hl-strong" aria-label="Agent's score" /> : null}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
          <div className={cn("flex items-center justify-between gap-3", selOpt && "mt-3 border-t border-line pt-3")}>
            <div className="min-w-0 text-[13px] text-ink-2">
              Weight for <span className="font-semibold text-ink">{selCrit.label}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setWeight(sel.c, value.weights[sel.c] - 1)}
                disabled={value.weights[sel.c] <= 0}
                className="grid size-11 place-items-center rounded-xl border border-line-2 bg-surface disabled:opacity-35"
                aria-label="Less weight"
              >
                <Minus size={16} />
              </button>
              <span className="tabular w-8 text-center text-[16px] font-semibold">{value.weights[sel.c]}</span>
              <button
                type="button"
                onClick={() => setWeight(sel.c, value.weights[sel.c] + 1)}
                disabled={value.weights[sel.c] >= 10}
                className="grid size-11 place-items-center rounded-xl border border-line-2 bg-surface disabled:opacity-35"
                aria-label="More weight"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <p className="px-1 text-[13px] text-ink-3">
          Scores are the agent's. Tap any cell to rescore it, or a criterion to change how much it counts.
        </p>
      )}

      {changed ? (
        <button type="button" onClick={reset} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1 text-[13px] font-medium text-ink-2 hover:text-ink">
          <RotateCcw size={14} /> Back to the agent's scores
        </button>
      ) : null}

      {/* pick */}
      <div>
        <div className="mb-2 px-1 text-[13px] font-medium text-ink-2">Your pick</div>
        <div role="radiogroup" aria-label="Pick" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {opts.map((o) => {
            const on = value.pick === o.k;
            return (
              <button
                key={o.k}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ ...value, pick: o.k })}
                className={cn(
                  "flex min-h-14 items-center gap-3 rounded-2xl border bg-surface px-3.5 text-left transition-[border-color,box-shadow] duration-150",
                  on ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line-2 hover:border-ink-3/40",
                )}
              >
                <span
                  className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold", on ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2 ring-1 ring-line-2")}
                  aria-hidden
                >
                  {on ? <Check size={14} strokeWidth={3} /> : o.k}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{o.label}</span>
                  <span className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                    {winner === o.k ? <span className="text-[11px] font-semibold tracking-wide text-ink-2 uppercase">Top score</span> : null}
                    {rec === o.k ? <RecTag /> : null}
                  </span>
                </span>
                <span className="tabular text-[15px] font-semibold text-ink-2">{totals[o.k]}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ScoreDots({ n }: { n: number }) {
  return (
    <span className="flex flex-col items-center gap-1">
      <span className={cn("tabular text-[15px] leading-none font-semibold", n ? "text-ink" : "text-ink-3")}>{n || "-"}</span>
      <span className="flex gap-[2px]" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={cn("h-[3px] w-[5px] rounded-full", i <= n ? "bg-accent" : "bg-line-2")} />
        ))}
      </span>
    </span>
  );
}
