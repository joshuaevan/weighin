import type { ServerConfig } from "./config.ts";

/** Fire-and-forget push via ntfy. Never throws. */
export function notifier(cfg: ServerConfig) {
  return (title: string, body: string, path?: string, tags = "thinking") => {
    if (!cfg.ntfyUrl) return;
    const headers: Record<string, string> = { Title: title, Tags: tags };
    if (cfg.ntfyToken) headers.Authorization = `Bearer ${cfg.ntfyToken}`;
    if (path && cfg.publicUrl) headers.Click = `${cfg.publicUrl.replace(/\/$/, "")}${path}`;
    fetch(cfg.ntfyUrl, { method: "POST", body, headers }).catch(() => {});
  };
}
