import { useEffect } from "react";
import { queryClient } from "./api";
import { liveSignal, needsLogin, useSignal } from "./store";

type Msg = { type: "change" } | { type: "state"; state: "connecting" | "live" | "offline" };

/**
 * Live updates. Every `change` event invalidates cached queries so new questions and
 * decisions show up without a refresh. Bursts are batched into one refetch.
 *
 * Only one tab holds the EventSource: over HTTP/1.1 each stream pins one of the browser's
 * six connections per host, and a few open tabs would starve normal API calls. A Web Lock
 * picks the leader, and it relays events to the other tabs over a BroadcastChannel.
 */
export function useLiveUpdates() {
  const locked = useSignal(needsLogin);
  useEffect(() => {
    if (locked || typeof EventSource === "undefined") return;
    let timer: number | undefined;
    const flush = () => {
      timer = undefined;
      void queryClient.invalidateQueries();
    };
    const onChange = () => {
      if (timer === undefined) timer = window.setTimeout(flush, 150);
    };

    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("weighin-live") : undefined;
    channel?.addEventListener("message", (e: MessageEvent<Msg>) => {
      if (e.data.type === "change") onChange();
      else liveSignal.set(e.data.state);
    });

    const abort = new AbortController();
    let stopStream: (() => void) | undefined;

    const runStream = () =>
      new Promise<void>((resolve) => {
        let es: EventSource | undefined;
        let retry: number | undefined;
        let backoff = 1000;
        const setState = (s: "connecting" | "live" | "offline") => {
          liveSignal.set(s);
          channel?.postMessage({ type: "state", state: s } satisfies Msg);
        };
        const connect = () => {
          setState("connecting");
          es = new EventSource("/api/stream", { withCredentials: true });
          es.addEventListener("open", () => {
            backoff = 1000;
            setState("live");
          });
          es.addEventListener("change", () => {
            onChange();
            channel?.postMessage({ type: "change" } satisfies Msg);
          });
          es.addEventListener("error", () => {
            setState("offline");
            es?.close();
            // If the server locked us out, a plain fetch surfaces the 401 and shows the login.
            void queryClient.invalidateQueries({ queryKey: ["stats"] });
            retry = window.setTimeout(connect, backoff);
            backoff = Math.min(backoff * 2, 30_000);
          });
        };
        connect();
        stopStream = () => {
          es?.close();
          window.clearTimeout(retry);
          resolve();
        };
      });

    if (navigator.locks && channel) {
      liveSignal.set("live");
      void navigator.locks.request("weighin-live", { signal: abort.signal }, runStream).catch(() => undefined);
    } else {
      void runStream();
    }

    return () => {
      abort.abort();
      stopStream?.();
      channel?.close();
      window.clearTimeout(timer);
    };
  }, [locked]);
}
