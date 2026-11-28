import { useSyncExternalStore } from "react";

/** Tiny observable value, for app-wide state that lives outside react-query. */
export function signal<T>(initial: T) {
  let value = initial;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      if (Object.is(next, value)) return;
      value = next;
      subs.forEach((s) => s());
    },
    subscribe(fn: () => void) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
  };
}

const KEY = "weighin.human";

function readHuman(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export const humanSignal = signal(readHuman());
export const needsLogin = signal(false);
export const liveSignal = signal<"connecting" | "live" | "offline">("connecting");

export function setHuman(name: string) {
  const v = name.trim().slice(0, 80);
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: keep it in memory */
  }
  humanSignal.set(v);
}

export function useSignal<T>(s: { get: () => T; subscribe: (fn: () => void) => () => void }): T {
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

export const useHuman = () => useSignal(humanSignal);
