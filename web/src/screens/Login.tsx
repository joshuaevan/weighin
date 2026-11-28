import { useState } from "react";
import { KeyRound } from "lucide-react";
import { ApiError, endpoints, queryClient } from "../lib/api";
import { needsLogin } from "../lib/store";
import { Button, Logo } from "../components/ui";

export function Login() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;
    setBusy(true);
    setError("");
    try {
      await endpoints.login(token.trim());
      needsLogin.set(false);
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "That token didn't match. Check WEIGHIN_TOKEN on the server." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-safe pb-safe flex min-h-dvh flex-col items-center justify-center px-6">
      <div className="fade-in w-full max-w-sm">
        <Logo className="mb-10" />
        <h1 className="serif text-[34px] leading-[1.1] font-medium tracking-[-0.02em]">
          Your agents ask.
          <br />
          <span className="marker">You weigh in.</span>
        </h1>
        <p className="mt-3 text-[15px] text-ink-2">This server is locked. Enter the access token to see your questions and decisions.</p>
        <form onSubmit={submit} className="mt-8 space-y-3">
          <label className="block">
            <span className="sr-only">Access token</span>
            <div className="relative">
              <KeyRound size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" />
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Access token"
                autoComplete="current-password"
                autoFocus
                className="block min-h-12 w-full rounded-xl border border-line-2 bg-surface pr-3.5 pl-10 outline-none transition-shadow focus:border-accent focus:ring-4 focus:ring-accent-soft"
              />
            </div>
          </label>
          {error ? (
            <p className="text-[13px] text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy || !token.trim()}>
            {busy ? "Checking" : "Open WeighIn"}
          </Button>
        </form>
      </div>
    </div>
  );
}
