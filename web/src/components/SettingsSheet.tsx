import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ChevronRight, FolderTree } from "lucide-react";
import { endpoints, queryClient } from "../lib/api";
import { setHuman, useHuman } from "../lib/store";
import { Button, Sheet } from "./ui";

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const human = useHuman();
  const [name, setName] = useState(human);
  useEffect(() => {
    if (open) setName(human);
  }, [open, human]);
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => fetch("/api/health").then((r) => r.json() as Promise<{ version: string; auth: boolean; llm: boolean }>),
    enabled: open,
    staleTime: 60_000,
  });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setHuman(name);
    onClose();
  };

  const logout = async () => {
    await endpoints.logout().catch(() => undefined);
    queryClient.clear();
    window.location.reload();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Settings">
      <form onSubmit={save} className="space-y-5">
        <label className="block">
          <span className="text-[13px] font-medium text-ink-2">Your name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Josh"
            autoComplete="given-name"
            maxLength={80}
            className="mt-1.5 block min-h-12 w-full rounded-xl border border-line-2 bg-surface px-3.5 outline-none transition-shadow focus:border-accent focus:ring-4 focus:ring-accent-soft"
          />
          <span className="mt-1.5 block text-[13px] text-ink-3">Shown on every answer and decision you make. Stored on this device only.</span>
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" size="lg" className="flex-1">
            Save
          </Button>
        </div>
        <Link
          href="/organize"
          onClick={onClose}
          className="flex min-h-12 items-center gap-3 rounded-xl border border-line-2 bg-surface px-3.5 text-[14px] font-medium text-ink transition-colors hover:bg-surface-2"
        >
          <FolderTree size={17} className="text-ink-3" />
          <span className="flex-1">Organize orgs, projects, and categories</span>
          <ChevronRight size={16} className="text-ink-3" />
        </Link>
        <div className="flex items-center justify-between border-t border-line pt-4 text-[13px] text-ink-3">
          <span>{health.data ? `WeighIn ${health.data.version}${health.data.llm ? " · extraction on" : ""}` : "WeighIn"}</span>
          {health.data?.auth ? (
            <button type="button" onClick={logout} className="min-h-9 rounded-lg px-2 font-medium text-ink-2 hover:text-ink">
              Sign out
            </button>
          ) : null}
        </div>
      </form>
    </Sheet>
  );
}
