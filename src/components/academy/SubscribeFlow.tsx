"use client";

import { useState } from "react";
import { useLeaveToPay } from "@/components/app/useLeaveToPay";
import { Button } from "@/components/ui/Button";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { LEVEL_LABEL } from "@/lib/level";
import type { GceLevel } from "@/lib/types";

export interface PlanOption {
  key: string;
  label: string;
  fullPriceFcfa: number;
  /** What is really paid, invitation credit taken off. */
  priceFcfa: number;
  accessUntil: string;
}

/** What can be bought for one level. A plan opens that level only. */
export interface LevelOffer {
  level: GceLevel;
  activeUntil: string | null;
  plans: PlanOption[];
}

type Step = "form" | "confirm";

const fcfa = (n: number) => `${n.toLocaleString("en-US")} FCFA`;

/** Level, then plan, then a summary to check, then the payment page. */
export function SubscribeFlow({ offers, initialLevel }: { offers: LevelOffer[]; initialLevel: GceLevel | null }) {
  const [step, setStep] = useState<Step>("form");
  const [planKey, setPlanKey] = useState("month1");
  const [level, setLevel] = useState<GceLevel | null>(initialLevel);
  const [error, setError] = useState<string | null>(null);
  const { leaving, leave, stay } = useLeaveToPay();
  const { plans, activeUntil } = offers.find((o) => o.level === level) ?? offers[0];
  const plan = plans.find((p) => p.key === planKey) ?? plans[0];
  const levelName = level ? LEVEL_LABEL[level] : "";
  const otherName = LEVEL_LABEL[level === "O_LEVEL" ? "A_LEVEL" : "O_LEVEL"];

  /** First tap: shows the summary. Nothing is started. */
  function review() {
    setError(null);
    setStep("confirm");
  }

  /** Second tap: opens the payment page. No money moves before the student approves it there. */
  async function pay() {
    if (leaving || !level) return;
    setError(null);
    leave();
    try {
      const res = await fetch("/api/academy/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level, plan: plan.key }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Payment failed");
      window.location.assign(data.checkoutUrl ?? `/pay/subscription/${data.subscriptionId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed");
      stay();
    }
  }

  const errorBox = error && (
    <p role="alert" className="rounded-control bg-danger/10 px-3 py-2 text-sm text-danger">
      {error}
    </p>
  );

  if (step === "confirm") {
    return (
      <GlassPanel className="mt-6 flex flex-col gap-4 p-6">
        <h1 className="text-xl font-bold text-ink">Please check before paying</h1>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-control border-2 border-accent-b/30 bg-accent-b/5 p-4 text-[15px]">
          <dt className="text-ink-dim">Level</dt>
          <dd className="text-lg font-bold text-accent-b">{levelName} only</dd>
          <dt className="text-ink-dim">Plan</dt>
          <dd className="font-semibold text-ink">{plan.label}</dd>
          <dt className="text-ink-dim">Access until</dt>
          <dd className="font-semibold text-ink">{plan.accessUntil}</dd>
          {plan.priceFcfa < plan.fullPriceFcfa && (
            <>
              <dt className="text-ink-dim">My credit</dt>
              <dd className="font-semibold text-accent-o">−{fcfa(plan.fullPriceFcfa - plan.priceFcfa)}</dd>
            </>
          )}
          <dt className="text-ink-dim">Amount</dt>
          <dd className="font-semibold text-ink">{fcfa(plan.priceFcfa)}</dd>
        </dl>
        {errorBox}
        <Button type="button" onClick={pay} disabled={leaving} className="w-full py-3.5 text-base">
          {leaving ? "Opening the payment page…" : "Pay with MTN MoMo or Orange Money"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setStep("form")}
          disabled={leaving}
          className="w-full"
        >
          Go back
        </Button>
        <p className="-mt-1 text-center text-xs leading-relaxed text-ink-faint">
          You will pay on the secure page of Fapshi, our payment partner, then come back here.
        </p>
      </GlassPanel>
    );
  }

  return (
    <>
      <h1 className="mt-3 text-2xl font-bold text-ink">{level && activeUntil ? `Extend ${levelName}` : "Subscribe to Academy"}</h1>
      <p className="mt-1 text-sm leading-relaxed text-ink-dim">
        {level && activeUntil
          ? `${levelName} is open until ${activeUntil}. A new plan is added after that date.`
          : "Unlimited practice in every subject of the level you choose."}
      </p>

      <div className="mt-5" role="group" aria-label="Choose your level">
        <span className="mb-2 block text-sm font-medium text-ink">1. Choose your level</span>
        <div className="grid grid-cols-2 gap-2">
          {offers.map((o) => (
            <button
              type="button"
              key={o.level}
              onClick={() => setLevel(o.level)}
              aria-pressed={level === o.level}
              className={`rounded-2xl border-2 px-3 py-4 text-center transition-colors ${
                level === o.level ? "border-accent-b bg-accent-b text-white" : "border-glass-border bg-white text-ink"
              }`}
            >
              <span className="block text-lg font-bold">{LEVEL_LABEL[o.level]}</span>
              <span className={`block text-xs ${level === o.level ? "text-white/90" : "text-ink-dim"}`}>
                from {fcfa(o.plans[0].priceFcfa)}
              </span>
            </button>
          ))}
        </div>
        {level && (
          <p className="mt-2 text-xs leading-relaxed text-ink-dim">
            This plan opens {levelName} only. {otherName} needs its own plan.
          </p>
        )}
      </div>

      {level && (
      <>
      <fieldset className="mt-5">
        <legend className="mb-2 text-sm font-medium text-ink">2. Choose your plan</legend>
        <div className="flex flex-col gap-2.5">
          {plans.map((p) => (
            <label
              key={p.key}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent-b ${
                p.key === plan.key ? "border-accent-a bg-accent-a/5" : "border-glass-border bg-white"
              }`}
            >
              <input
                type="radio"
                name="plan"
                value={p.key}
                checked={p.key === plan.key}
                onChange={() => setPlanKey(p.key)}
                className="sr-only"
              />
              <span>
                <span className="block font-bold text-ink">{p.label}</span>
                <span className="block text-xs text-ink-dim">Access until {p.accessUntil}</span>
              </span>
              <span className="shrink-0 text-right text-lg font-bold text-ink">
                {p.priceFcfa < p.fullPriceFcfa && (
                  <s className="block text-xs font-medium text-ink-faint">{fcfa(p.fullPriceFcfa)}</s>
                )}
                {fcfa(p.priceFcfa)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-6 flex flex-col gap-4">
        {errorBox}
        <Button type="button" onClick={review} className="w-full py-3.5 text-base">
          Continue
        </Button>
        <p className="-mt-1 text-center text-xs leading-relaxed text-ink-faint">
          One payment, no automatic renewal.
        </p>
      </div>
      </>
      )}
    </>
  );
}
