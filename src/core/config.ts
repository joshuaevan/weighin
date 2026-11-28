import { homedir } from "node:os";
import { join } from "node:path";

export type ServerConfig = {
  port: number;
  host: string;
  db: string;
  token?: string;
  publicUrl?: string;
  human?: string;
  ntfyUrl?: string;
  ntfyToken?: string;
  llm?: { baseUrl: string; apiKey?: string; model: string };
};

const env = (k: string) => {
  const v = process.env[k];
  return v && v.trim() ? v.trim() : undefined;
};

export function serverConfig(over: Partial<ServerConfig> = {}): ServerConfig {
  const baseUrl = env("WEIGHIN_LLM_BASE_URL");
  const model = env("WEIGHIN_LLM_MODEL");
  return {
    port: Number(env("WEIGHIN_PORT") ?? env("PORT") ?? 7744),
    host: env("WEIGHIN_HOST") ?? "0.0.0.0",
    db: env("WEIGHIN_DB") ?? join(homedir(), ".weighin", "weighin.db"),
    token: env("WEIGHIN_TOKEN"),
    publicUrl: env("WEIGHIN_PUBLIC_URL"),
    human: env("WEIGHIN_HUMAN"),
    ntfyUrl: env("WEIGHIN_NTFY_URL"),
    ntfyToken: env("WEIGHIN_NTFY_TOKEN"),
    llm: baseUrl && model ? { baseUrl, model, apiKey: env("WEIGHIN_LLM_API_KEY") } : undefined,
    ...over,
  };
}

export type ClientConfig = { url: string; token?: string; model?: string; client?: string; human?: string; project?: string };

export function clientConfig(): ClientConfig {
  return {
    url: (env("WEIGHIN_URL") ?? "http://localhost:7744").replace(/\/$/, ""),
    token: env("WEIGHIN_TOKEN"),
    model: env("WEIGHIN_MODEL"),
    client: env("WEIGHIN_CLIENT"),
    human: env("WEIGHIN_HUMAN"),
    project: env("WEIGHIN_PROJECT"),
  };
}
