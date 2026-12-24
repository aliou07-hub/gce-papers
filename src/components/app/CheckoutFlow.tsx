"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { Button } from "@/components/ui/Button";
import { useLeaveToPay } from "./useLeaveToPay";

type Step = "loading" | "ready" | "error";

export function CheckoutFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = Object.fromEntries(searchParams.entries());

  const [step, setStep] = useState<Step>("loading");
  const [quote, setQuote] = useState<{ label: string; amountFcfa: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { leaving, leave, stay } = useLeaveToPay();

  useEffect(() => {
    const qs = new URLSearchParams(query).toString();
    fetch(`/api/checkout/quote?${qs}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not load this item");
        setQuote(data);
        setStep("ready");
      })
      .catch((e) => {
        setError(e.message);
        setStep("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.toString()]);

  /** Opens the payment page. No money moves before the student approves it there. */
  async function pay() {
    if (leaving) return;
    setError(null);
    leave();
    try {
      const res = await fetch("/api/purchases/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(query),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Payment failed");
      window.location.assign(data.checkoutUrl ?? `/pay/purchase/${data.purchaseId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed");
      stay();
    }
  }

  if (step === "loading") {
    return <p className="text-center text-sm text-ink-dim">Loading…</p>;
  }

  if (step === "error") {
    return (
      <GlassPanel className="p-6 text-center">
        <p className="text-danger">{error}</p>
        <Button variant="ghost" className="mt-4" onClick={() => router.back()}>
          Go back
        </Button>
      </GlassPanel>
    );
  }

  return (
    <GlassPanel className="p-6">
      <h1 className="text-xl font-bold text-ink">Confirm purchase</h1>
      <div className="mt-4 rounded-control bg-accent-a/6 p-4">
        <p className="text-sm text-ink-dim">{quote?.label}</p>
        <p className="mt-1 text-2xl font-bold text-ink">{quote?.amountFcfa.toLocaleString("en-US")} FCFA</p>
      </div>
      <div className="mt-5 flex flex-col gap-4">
        {error && (
          <p role="alert" className="rounded-control bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="button" onClick={pay} disabled={leaving} className="w-full py-3.5 text-base">
          {leaving ? "Opening the payment page…" : "Pay with MTN MoMo or Orange Money"}
        </Button>
        <p className="-mt-1 text-center text-xs leading-relaxed text-ink-faint">
          You will pay on the secure page of Fapshi, our payment partner, then come back here.
        </p>
      </div>
    </GlassPanel>
  );
}
