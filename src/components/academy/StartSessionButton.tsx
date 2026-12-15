"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

/** Starts a session (or a "retry my mistakes" session) and opens it. */
export function StartSessionButton({
  subjectId,
  retryFromSessionId,
  label = "Start practice",
  variant = "primary",
  className = "mt-4 w-full py-3.5 text-base",
}: {
  subjectId: string;
  retryFromSessionId?: string;
  label?: string;
  variant?: "primary" | "ghost";
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/academy/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectId, retryFromSessionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(
          data.reason === "free_allowance_used"
            ? "You've used your free questions for this subject. Subscriptions are coming soon."
            : data.error ?? "Could not start the session"
        );
        setBusy(false);
        return;
      }
      router.push(`/academy/session/${data.sessionId}`);
    } catch {
      setMessage("No connection. Check your internet and try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant={variant} onClick={start} disabled={busy} className={className}>
        {busy ? "Preparing questions…" : label}
      </Button>
      {message && <p className="mt-3 text-sm text-danger">{message}</p>}
    </>
  );
}
