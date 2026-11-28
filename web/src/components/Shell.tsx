import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Archive, Inbox, ScrollText, Settings2 } from "lucide-react";
import { endpoints, keys } from "../lib/api";
import { cn } from "../lib/format";
import { liveSignal, useHuman, useSignal } from "../lib/store";
import { Avatar, Logo } from "./ui";
import { SettingsSheet } from "./SettingsSheet";

const NAV = [
  { href: "/", label: "Inbox", icon: Inbox, match: (p: string) => p === "/" || p.startsWith("/s/") },
  { href: "/d", label: "Decisions", icon: ScrollText, match: (p: string) => p === "/d" || p.startsWith("/d/") },
  { href: "/captures", label: "Captures", icon: Archive, match: (p: string) => p.startsWith("/captures") },
];

export function Shell({ children }: { children: ReactNode }) {
  const [path] = useLocation();
  const [settings, setSettings] = useState(false);
  const human = useHuman();
  const live = useSignal(liveSignal);
  const stats = useQuery({ queryKey: keys.stats, queryFn: endpoints.stats });
  const badge = (href: string) => (href === "/" ? stats.data?.open_questions : href === "/captures" ? stats.data?.pending_captures : undefined);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-bg-elev px-3 py-5 lg:flex">
        <Link href="/" className="mb-7 rounded-lg px-2.5 py-1">
          <Logo />
        </Link>
        <nav className="flex flex-col gap-0.5" aria-label="Main">
          {NAV.map((n) => {
            const on = n.match(path);
            const b = badge(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-[14px] font-medium transition-colors",
                  on ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                )}
              >
                <n.icon size={17} strokeWidth={on ? 2.2 : 1.8} />
                <span className="flex-1">{n.label}</span>
                {b ? <span className="tabular rounded-full bg-accent px-1.5 py-px text-[11px] font-semibold text-accent-ink">{b}</span> : null}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3">
          <p className="px-2.5 text-[13px] leading-snug text-ink-3">
            Your agents ask.
            <br />
            <span className="marker text-ink-2">You weigh in.</span>
          </p>
          <button
            onClick={() => setSettings(true)}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            {human ? <Avatar name={human} size={26} /> : <Settings2 size={17} />}
            <span className="flex-1 truncate font-medium">{human || "Set your name"}</span>
            <LiveDot state={live} />
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        {/* mobile top bar */}
        <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-xl lg:hidden">
          <div className="px-safe flex h-13 items-center justify-between">
            <Link href="/" className="-ml-1 rounded-lg px-1 py-1">
              <Logo />
            </Link>
            <button
              onClick={() => setSettings(true)}
              className="-mr-2 flex min-h-11 items-center gap-2 rounded-xl px-2 text-ink-2"
              aria-label="Settings"
            >
              <LiveDot state={live} />
              {human ? <Avatar name={human} size={28} /> : <Settings2 size={19} />}
            </button>
          </div>
        </header>

        <main className="pb-tabbar">{children}</main>
      </div>

      {/* mobile tab bar */}
      <nav
        aria-label="Main"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg-elev/90 backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto grid h-[60px] max-w-md grid-cols-3">
          {NAV.map((n) => {
            const on = n.match(path);
            const b = badge(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={cn("relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors", on ? "text-ink" : "text-ink-3")}
              >
                <span className="relative">
                  <n.icon size={22} strokeWidth={on ? 2.1 : 1.7} />
                  {b ? (
                    <span className="tabular absolute -top-1.5 -right-2.5 min-w-[18px] rounded-full border-2 border-bg-elev bg-accent px-1 text-center text-[10px] leading-[14px] font-semibold text-accent-ink">
                      {b}
                    </span>
                  ) : null}
                </span>
                {n.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}

function LiveDot({ state }: { state: "connecting" | "live" | "offline" }) {
  const label = state === "live" ? "Live updates on" : state === "connecting" ? "Connecting" : "Offline, retrying";
  return (
    <span className="inline-flex items-center" title={label}>
      <span
        className={cn("size-2 rounded-full", state === "live" ? "bg-ok" : state === "connecting" ? "pulse-dot bg-ink-3" : "bg-warn")}
        aria-hidden
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function PageHeader({ title, sub, right, back }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; back?: ReactNode }) {
  return (
    <div className="px-safe mx-auto max-w-3xl pt-5 pb-4 lg:px-10 lg:pt-10">
      {back}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="serif text-[30px] leading-[1.1] font-medium tracking-[-0.02em] lg:text-[36px]">{title}</h1>
          {sub ? <div className="mt-1.5 text-[14px] text-ink-2">{sub}</div> : null}
        </div>
        {right}
      </div>
    </div>
  );
}

export function Page({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return <div className={cn("px-safe mx-auto lg:px-10", wide ? "max-w-5xl" : "max-w-3xl")}>{children}</div>;
}
