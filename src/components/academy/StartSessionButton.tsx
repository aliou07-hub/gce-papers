"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { LEVEL_LABEL } from "@/lib/level";
import type { GceLevel } from "@/lib/types";

/** Starts a session (or a "retry my mistakes" session) and opens it. */
export function StartSessionButton({
  subjectId,
  level,
  retryFromSessionId,
  label = "Start the quiz",
  variant = "primary",
  className = "mt-4 w-full py-3.5 text-base",
}: {
  subjectId: string;
  level: GceLevel;
  retryFromSessionId?: string;
  label?: string;
  variant?: "primary" | "ghost";
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [needsPlan, setNeedsPlan] = useState<"free_used" | "ended" | null>(null);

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
        if (data.reason === "free_allowance_used") setNeedsPlan("free_used");
        else if (data.reason === "subscription_needed") setNeedsPlan("ended");
        else setMessage(data.error ?? "Could not start the session");
        setBusy(false);
        return;
      }
      router.push(`/academy/session/${data.sessionId}`);
    } catch {
      setMessage("No connection. Check your internet and try again.");
      setBusy(false);
    }
  }

  if (needsPlan) {
    return (
      <div className="mt-4 rounded-2xl border-2 border-accent-a/30 bg-accent-a/5 p-4 text-left">
        <p className="font-bold text-ink">
          {needsPlan === "ended"
            ? `This quiz needs the ${LEVEL_LABEL[level]} subscription`
            : "You've used your free questions for this subject"}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-ink-dim">
          Subscribe to practise without limit in every {LEVEL_LABEL[level]} subject, from{" "}
          {ACADEMY_CONFIG.plans.month1.priceFcfa[level].toLocaleString("en-US")} FCFA a month.
        </p>
        <Link href={`/academy/subscribe?level=${level}`} className="mt-3 block">
          <Button type="button" className="w-full py-3.5 text-base">
            See the plans
          </Button>
        </Link>
      </div>
    );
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
