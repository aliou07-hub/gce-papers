"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { safeNext } from "@/lib/safeNext";

const TRIES = 3;
const TIMEOUT_MS = 20_000;

/** After a plain form (see readAuthRequest) the address only holds a status. */
const STATUS_TEXT: Record<string, string> = {
  "400": "Check your phone number and your password, then try again.",
  "401": "Incorrect phone number or password",
  "409": "An account with this phone number already exists. Log in instead.",
  "429": "Too many attempts. Wait a few minutes and try again.",
};

const noSubscription = () => () => {};
const readSearch = () => window.location.search;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends the form; on a lost connection or a busy server, tries again by itself. */
async function send(mode: string, body: string, onSlow: () => void) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = await res.json();
      if (res.status < 500 || i === TRIES) return { ok: res.ok, error: data.error as string | undefined };
    } catch {
      if (i === TRIES) return { ok: false, error: "Your connection is too weak. Check your internet and tap the button again." };
    }
    onSlow();
    await pause(1500 * i);
  }
}

/**
 * The page itself is the same for everyone, so it opens at once. It is a real
 * form: if the student taps the button before the script has arrived, the
 * browser sends it and logging in still works.
 */
export function AuthForm({ mode }: { mode: "signup" | "login" }) {
  const search = useSyncExternalStore(noSubscription, readSearch, () => "");
  const query = new URLSearchParams(search);
  const [sendError, setSendError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "slow">("idle");
  const [showPassword, setShowPassword] = useState(false);
  const error = status === "idle" ? (sendError ?? (query.has("error") ? (STATUS_TEXT[query.get("error")!] ?? "Something went wrong. Try again.") : null)) : null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status !== "idle") return;
    const body = JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)));
    setStatus("sending");
    const result = await send(mode, body, () => setStatus("slow"));
    if (!result.ok) {
      setSendError(result.error ?? "Something went wrong. Try again.");
      setStatus("idle");
      return;
    }
    // A full page load on purpose: the router remembers, from before the
    // login, that this page answers "go to /login", and would come back here.
    window.location.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
  }

  const isSignup = mode === "signup";
  const next = safeNext(query.get("next"));
  const other = `/${isSignup ? "login" : "signup"}${next === "/space" ? "" : `?next=${encodeURIComponent(next)}`}`;

  return (
    <GlassPanel className="w-full max-w-sm !p-0 overflow-hidden">
      <div className="flex items-center justify-between border-b border-ink/15 px-6 py-3 text-[11px] tracking-wide text-ink-dim">
        <span>GCE Papers</span>
        <span>{isSignup ? "New Candidate" : "Returning Candidate"}</span>
      </div>
      <div className="h-[3px] bg-ink" />

      <div className="p-6">
        <h1 className="text-2xl font-bold text-ink">{isSignup ? "Create your account" : "Welcome back"}</h1>
        <p className="mt-1 text-sm text-ink-dim">
          {isSignup ? "Your phone number and a password. That is all." : "Log in with your phone number and password."}
        </p>

        <form method="post" action={`/api/auth/${mode}`} onSubmit={handleSubmit} className="mt-7 flex flex-col gap-5">
          <div>
            <label htmlFor="phone" className="block text-[13px] text-ink-dim">
              Phone number
            </label>
            <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="6XX XXX XXX" required />
          </div>

          <div>
            <div className="flex items-center justify-between text-[13px] text-ink-dim">
              <label htmlFor="password">Password</label>
              <button type="button" onClick={() => setShowPassword((v) => !v)} className="px-1 font-medium text-accent-b">
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete={isSignup ? "new-password" : "current-password"}
              placeholder={isSignup ? "At least 6 characters" : "Your password"}
              required
              minLength={isSignup ? 6 : undefined}
            />
          </div>

          {error && (
            <p role="alert" className="border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}

          <Button type="submit" disabled={status !== "idle"} className="mt-1 w-full">
            {status === "sending" ? "Please wait…" : status === "slow" ? "Slow connection, still trying…" : isSignup ? "Sign up" : "Log in"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-dim">
          {isSignup ? "Already have an account? " : "New here? "}
          <Link href={other} className="font-medium text-accent-a-soft">
            {isSignup ? "Log in" : "Sign up"}
          </Link>
        </p>
      </div>
    </GlassPanel>
  );
}
