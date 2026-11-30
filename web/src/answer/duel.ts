// Head to head: a merge sort where the human is the comparator. Every pick is stored as
// "winner>loser", so replaying the sort over the saved picks lands on the next undecided pair.
// Closing the tab loses nothing, and undo is just deleting the last pick.

export type Wins = Record<string, unknown>;

const PENDING = Symbol("pending");

function replay(keys: string[], beats: (a: string, b: string) => boolean | undefined): { order?: string[]; pair?: [string, string] } {
  let pair: [string, string] | undefined;
  const sort = (arr: string[]): string[] => {
    if (arr.length < 2) return arr;
    const mid = Math.ceil(arr.length / 2);
    const l = sort(arr.slice(0, mid));
    const r = sort(arr.slice(mid));
    const out: string[] = [];
    let i = 0;
    let j = 0;
    while (i < l.length && j < r.length) {
      const w = beats(l[i], r[j]);
      if (w === undefined) {
        pair = [l[i], r[j]];
        throw PENDING;
      }
      out.push(w ? l[i++] : r[j++]);
    }
    return [...out, ...l.slice(i), ...r.slice(j)];
  };
  try {
    return { order: sort(keys) };
  } catch (e) {
    if (e !== PENDING) throw e;
    return { pair };
  }
}

/** The finished order, or the next pair to show. */
export function duelState(keys: string[], wins: Wins) {
  return replay(keys, (a, b) => (wins[`${a}>${b}`] ? true : wins[`${b}>${a}`] ? false : undefined));
}

/** The picks that produce a known order, so a saved answer can be reopened and adjusted. */
export function winsFromOrder(keys: string[], order: string[]): Wins {
  const rank = new Map(order.map((k, i) => [k, i]));
  const wins: Wins = {};
  replay(keys, (a, b) => {
    const first = (rank.get(a) ?? 0) < (rank.get(b) ?? 0);
    wins[first ? `${a}>${b}` : `${b}>${a}`] = true;
    return first;
  });
  return wins;
}

/** Most comparisons a merge sort of n items can need. Same formula as duelMax in src/core/lists.ts. */
export function duelMax(n: number): number {
  return n < 2 ? 0 : duelMax(Math.ceil(n / 2)) + duelMax(Math.floor(n / 2)) + n - 1;
}
