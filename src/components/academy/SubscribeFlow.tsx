"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { CheckBadgeIcon, IconBadge, TONES } from "@/components/ui/IconBadge";
import { Input } from "@/components/ui/Input";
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

type Step = "form" | "confirm" | "sending" | "waiting" | "done";
type Operator = "MTN" | "ORANGE";

const OPERATOR_NAME = { MTN: "MTN MoMo", ORANGE: "Orange Money" } as const;
const POLL_EVERY_MS = 4000;
const GIVE_UP_AFTER_MS = 3 * 60 * 1000;

const fcfa = (n: number) => `${n.toLocaleString("en-US")} FCFA`;

/** Level, then plan, then the same two-step Mobile Money confirmation as the shop. */
export function SubscribeFlow({ offers, initialLevel }: { offers: LevelOffer[]; initialLevel: GceLevel | null }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("form");
  const [planKey, setPlanKey] = useState("month1");
  const [level, setLevel] = useState<GceLevel | null>(initialLevel);
  const [operator, setOperator] = useState<Operator>("MTN");
  const [momoNumber, setMomoNumber] = useState("");
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { plans, activeUntil } = offers.find((o) => o.level === level) ?? offers[0];
  const plan = plans.find((p) => p.key === planKey) ?? plans[0];
  const levelName = level ? LEVEL_LABEL[level] : "";
  const otherName = LEVEL_LABEL[level === "O_LEVEL" ? "A_LEVEL" : "O_LEVEL"];

  useEffect(() => {
    if (step !== "waiting" || !subscriptionId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();

    async function check() {
      try {
        const res = await fetch(`/api/academy/subscriptions/${subscriptionId}/status`, { cache: "no-store" });
        const data = await res.json();
        if (stopped) return;
        if (data.status === "confirmed") return setStep("done");
        if (data.status === "failed") {
          setError("The payment was declined or cancelled. Check your balance and try again.");
          return setStep("form");
        }
      } catch {
        // network blip: try again next round
      }
      if (stopped) return;
      if (Date.now() - started > GIVE_UP_AFTER_MS) {
        setError(
          "We haven't received the confirmation yet. If you approved the payment, do not pay again: reopen this page in a few minutes and your access will be active."
        );
        return setStep("form");
      }
      timer = setTimeout(check, POLL_EVERY_MS);
    }

    timer = setTimeout(check, POLL_EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [step, subscriptionId]);

  /** First tap: checks the number and shows the summary. Nothing is sent. */
  function review() {
    setError(null);
    const digits = momoNumber.replace(/\D/g, "").replace(/^237/, "");
    if (!/^6\d{8}$/.test(digits)) {
      setError("Enter your 9-digit Mobile Money number, e.g. 6XX XXX XXX.");
      return;
    }
    setMomoNumber(digits);
    setStep("confirm");
  }

  /** Second tap: the only place a payment is started. */
  async function send() {
    if (step !== "confirm" || !level) return;
    setError(null);
    setStep("sending");
    try {
      const res = await fetch("/api/academy/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level, plan: plan.key, momoNumber, operator }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Payment failed");
      if (data.confirmed) return setStep("done");
      setSubscriptionId(data.subscriptionId);
      setStep("waiting");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed");
      setStep("form");
    }
  }

  if (step === "waiting") {
    return (
      <GlassPanel className="mt-6 flex flex-col items-center p-8 text-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-accent-a/25 border-t-accent-a" />
        <h1 className="mt-5 text-xl font-bold text-ink">Check your phone</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-dim">
          A payment request of <span className="font-semibold text-ink">{fcfa(plan.priceFcfa)}</span> was sent to{" "}
          <span className="font-semibold text-ink">{momoNumber}</span>. Enter your {OPERATOR_NAME[operator]} PIN code
          to approve it.
        </p>
        <p className="mt-4 rounded-control bg-accent-a/8 px-4 py-3 text-sm text-ink-dim">
          No message on your phone? Dial{" "}
          <span className="font-semibold text-ink">{operator === "MTN" ? "*126#" : "#150*50#"}</span> to see and
          approve the pending payment.
        </p>
        <p className="mt-4 text-xs text-ink-faint">This page updates by itself. Don&apos;t close it.</p>
      </GlassPanel>
    );
  }

  if (step === "done") {
    return (
      <GlassPanel className="mt-6 flex flex-col items-center p-8 text-center">
        <IconBadge tone={TONES.mint} size={64}>
          <CheckBadgeIcon />
        </IconBadge>
        <h1 className="mt-4 text-xl font-bold text-ink">You&apos;re subscribed</h1>
        <p className="mt-1 text-sm text-ink-dim">
          Every {levelName} subject is open, with unlimited practice, until {plan.accessUntil}.
        </p>
        <Button
          className="mt-6 w-full py-3.5 text-base"
          onClick={() => {
            router.push("/academy");
            router.refresh();
          }}
        >
          Start practising
        </Button>
      </GlassPanel>
    );
  }

  const errorBox = error && (
    <p role="alert" className="rounded-control bg-danger/10 px-3 py-2 text-sm text-danger">
      {error}
    </p>
  );

  if (step === "confirm" || step === "sending") {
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
          <dt className="text-ink-dim">Network</dt>
          <dd className="font-semibold text-ink">{OPERATOR_NAME[operator]}</dd>
          <dt className="text-ink-dim">Number</dt>
          <dd className="font-semibold tracking-wide text-ink">{momoNumber}</dd>
          {plan.priceFcfa < plan.fullPriceFcfa && (
            <>
              <dt className="text-ink-dim">My credit</dt>
              <dd className="font-semibold text-accent-o">−{fcfa(plan.fullPriceFcfa - plan.priceFcfa)}</dd>
            </>
          )}
          <dt className="text-ink-dim">Amount</dt>
          <dd className="font-semibold text-ink">{fcfa(plan.priceFcfa)}</dd>
        </dl>
        <Button type="button" onClick={send} disabled={step === "sending"} className="w-full py-3.5 text-base">
          {step === "sending" ? "Sending request to your phone…" : "Yes, send the request"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setStep("form")}
          disabled={step === "sending"}
          className="w-full"
        >
          Go back
        </Button>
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

      <div className="mt-6">
        <span className="mb-2 block text-sm font-medium text-ink">3. Choose your network</span>
        <div className="grid grid-cols-2 gap-2">
          {(["MTN", "ORANGE"] as const).map((op) => (
            <button
              type="button"
              key={op}
              onClick={() => setOperator(op)}
              aria-pressed={operator === op}
              className={`rounded-control border-2 px-4 py-3 text-[15px] font-semibold transition-colors ${
                operator === op
                  ? op === "MTN"
                    ? "border-[#e6b800] bg-[#ffcc00]/20 text-ink"
                    : "border-[#ff7900] bg-[#ff7900]/12 text-ink"
                  : "border-glass-border bg-white text-ink-dim"
              }`}
            >
              {OPERATOR_NAME[op]}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-4">
        <div>
          <label htmlFor="academy-momo" className="mb-1 block text-sm font-medium text-ink">
            4. Your Mobile Money number
          </label>
          <Input
            id="academy-momo"
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            maxLength={16}
            placeholder="6XX XXX XXX"
            value={momoNumber}
            onChange={(e) => setMomoNumber(e.target.value)}
            className="text-lg tracking-wide"
          />
        </div>
        {errorBox}
        <Button type="button" onClick={review} className="w-full py-3.5 text-base">
          Continue
        </Button>
        <p className="-mt-1 text-center text-xs leading-relaxed text-ink-faint">
          One payment, no automatic renewal. You approve with your PIN code on your phone.
        </p>
      </div>
      </>
      )}
    </>
  );
}
