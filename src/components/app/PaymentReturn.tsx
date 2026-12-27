"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Confetti } from "@/components/space/Confetti";
import { Button } from "@/components/ui/Button";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { CheckBadgeIcon, IconBadge, TONES } from "@/components/ui/IconBadge";

const POLL_EVERY_MS = 4000;
const GIVE_UP_AFTER_MS = 3 * 60 * 1000;

const KINDS = {
  purchase: {
    statusUrl: (id: string) => `/api/purchases/${id}/status`,
    doneTitle: "Payment confirmed",
    doneText: "All the papers of this year are open. You will always find them in My papers.",
    doneLabel: "Open my papers",
    doneHref: "/purchases",
    againLabel: "Back to past papers",
    againHref: "/level",
  },
  subscription: {
    statusUrl: (id: string) => `/api/academy/subscriptions/${id}/status`,
    doneTitle: "You're subscribed",
    doneText: "Every subject of your level is open, with unlimited practice.",
    doneLabel: "Start practising",
    doneHref: "/academy",
    againLabel: "Try again",
    againHref: "/academy/subscribe",
  },
} as const;

type State = "checking" | "done" | "refused" | "slow" | "unknown";

/** Shown when the student comes back from the payment page. */
export function PaymentReturn({ kind, id }: { kind: keyof typeof KINDS; id: string }) {
  const router = useRouter();
  const text = KINDS[kind];
  const [state, setState] = useState<State>("checking");
  const [round, setRound] = useState(0);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();

    async function check() {
      try {
        const res = await fetch(KINDS[kind].statusUrl(id), { cache: "no-store" });
        if (stopped) return;
        if (res.status === 404) return setState("unknown");
        const { status } = await res.json();
        if (stopped) return;
        if (status === "confirmed") return setState("done");
        if (status === "failed" || status === "retry") return setState("refused");
      } catch {
        // network blip: try again next round
      }
      if (stopped) return;
      if (Date.now() - started > GIVE_UP_AFTER_MS) return setState("slow");
      timer = setTimeout(check, POLL_EVERY_MS);
    }

    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [kind, id, round]);

  const checkAgain = () => {
    setState("checking");
    setRound((n) => n + 1);
  };

  if (state === "done") {
    return (
      <GlassPanel className="flex flex-col items-center p-8 text-center">
        <Confetti />
        <IconBadge tone={TONES.mint} size={64}>
          <CheckBadgeIcon />
        </IconBadge>
        <h1 className="mt-4 text-xl font-bold text-ink">{text.doneTitle}</h1>
        <p className="mt-1 text-sm text-ink-dim">{text.doneText}</p>
        <Button
          className="mt-6 w-full py-3.5 text-base"
          onClick={() => {
            router.push(text.doneHref);
            router.refresh();
          }}
        >
          {text.doneLabel}
        </Button>
      </GlassPanel>
    );
  }

  if (state === "checking") {
    return (
      <GlassPanel className="flex flex-col items-center p-8 text-center" role="status">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-accent-a/25 border-t-accent-a" />
        <h1 className="mt-5 text-xl font-bold text-ink">Checking your payment…</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-dim">
          This takes a few seconds. This page updates by itself.
        </p>
      </GlassPanel>
    );
  }

  const [title, message] =
    state === "refused"
      ? ["The payment did not go through", "Nothing was unlocked. Check your Mobile Money balance and try again."]
      : state === "slow"
        ? [
            "No confirmation yet",
            "If you approved the payment, do not pay again: check again in a few minutes and everything will be open.",
          ]
        : ["Payment not found", "This payment does not belong to the account you are using."];

  return (
    <GlassPanel className="flex flex-col items-center p-8 text-center">
      <h1 className="text-xl font-bold text-ink">{title}</h1>
      <p role="alert" className="mt-2 text-[15px] leading-relaxed text-ink-dim">
        {message}
      </p>
      {state !== "unknown" && (
        <Button className="mt-6 w-full py-3.5 text-base" onClick={checkAgain}>
          I have paid, check again
        </Button>
      )}
      <Button variant="ghost" className="mt-3 w-full" onClick={() => router.push(text.againHref)}>
        {text.againLabel}
      </Button>
    </GlassPanel>
  );
}
