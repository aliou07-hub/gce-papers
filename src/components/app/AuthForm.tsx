"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Input } from "@/components/ui/Input";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { safeNext } from "@/lib/safeNext";
import { useQuery, withNext } from "./useNext";

const TRIES = 3;
const TIMEOUT_MS = 20_000;

/** After a plain form (see readAuthRequest) the address only holds a status. */
const STATUS_TEXT: Record<string, string> = {
  "400": "Check your phone number and your password, then try again.",
  "401": "Incorrect phone number or password",
  "409": "An account with this phone number already exists. Log in instead.",
  "429": "Too many attempts. Wait a few minutes and try again.",
};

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
  const isSignup = mode === "signup";
  const query = useQuery();
  const [sendError, setSendError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "slow">("idle");
  // Shown while signing up: a typing mistake there would lock the child out.
  const [showPassword, setShowPassword] = useState(isSignup);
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
    // login, that this page answers "go to /start", and would come back here.
    window.location.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
  }

  const tint = isSignup ? "var(--color-accent-o-deep)" : "var(--color-accent-b)";

  return (
    <div className="w-full max-w-sm">
      <GlassPanel className="overflow-hidden p-0">
        <div className="flex items-center gap-3 px-5 py-4 text-white" style={{ background: tint }}>
          <span aria-hidden="true" className="text-3xl">
            {isSignup ? "✨" : "👋"}
          </span>
          <div>
            <h1 className="text-xl font-bold leading-tight">{isSignup ? "Create my account" : "Welcome back"}</h1>
            <p className="text-sm">{isSignup ? "Free. It takes one minute." : "Log in with your phone number."}</p>
          </div>
        </div>

        <form method="post" action={`/api/auth/${mode}`} onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
          <div>
            <label htmlFor="phone" className="mb-1.5 block font-semibold text-ink">
              📱 {isSignup ? "Your phone number" : "Phone number"}
            </label>
            <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="6XX XXX XXX" aria-describedby={isSignup ? "phone-help" : undefined} required />
            {isSignup && (
              <p id="phone-help" className="mt-1.5 text-[13px] text-ink-dim">
                No phone? Use the number of a parent.
              </p>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="password" className="font-semibold text-ink">
                🔑 {isSignup ? "Choose a password" : "Password"}
              </label>
              <button type="button" onClick={() => setShowPassword((v) => !v)} className="px-2 py-1 text-sm font-semibold text-accent-b">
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
              placeholder={isSignup ? "At least 6 letters or numbers" : "Your password"}
              aria-describedby={isSignup ? "password-help" : undefined}
              required
              minLength={isSignup ? 6 : undefined}
            />
            {isSignup && (
              <p id="password-help" className="mt-1.5 text-[13px] text-ink-dim">
                Write it in your notebook, so you do not forget it.
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-control bg-danger/10 px-4 py-3 text-[15px] font-medium text-danger">
              {error}
            </p>
          )}

          <Button type="submit" tint={tint} disabled={status !== "idle"} className="w-full py-4 text-lg">
            {status === "sending" ? "Please wait…" : status === "slow" ? "Slow connection, still trying…" : isSignup ? "Create my account" : "Log in"}
          </Button>

          {!isSignup && (
            <Link href="/forgot" className="py-1 text-center text-[15px] font-semibold text-accent-b underline underline-offset-4">
              🤔 I forgot my password
            </Link>
          )}
        </form>
      </GlassPanel>

      <div className="mt-4 rounded-3xl bg-bg-mid p-5 text-center">
        <p className="mb-3 font-semibold text-ink">{isSignup ? "Do you already have an account?" : "You do not have an account yet?"}</p>
        <ButtonLink href={withNext(isSignup ? "/login" : "/signup", query)} tint={isSignup ? "blue" : "green"} className="w-full py-3.5 text-base">
          {isSignup ? "👋 Log in here" : "✨ Create my free account"}
        </ButtonLink>
      </div>
    </div>
  );
}
