import "server-only";
import { getPaymentProvider, type ProviderStatusResult } from "@/lib/payment";
import { askProvider, RECONCILE_WINDOW_MS } from "@/lib/payment/reconcile";
import { LEVEL_LABEL } from "@/lib/level";
import { checkSharedRateLimit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { GceLevel } from "@/lib/types";
import { currentSubscriptionEnd, isPlanAvailable, paidPeriod, type SubscriptionRow } from "./access";
import { ACADEMY_CONFIG, type AcademyPlanKey } from "./config";

/** "retry" is only shown, never stored: refused once, the link still works. */
export type SubscriptionPaymentStatus = SubscriptionRow["payment_status"] | "retry";

export function formatDoualaDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: ACADEMY_CONFIG.timeZone,
  }).format(date);
}

async function confirmedSubscriptions(userId: string): Promise<SubscriptionRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("academy_subscriptions")
    .select("level, payment_status, starts_at, ends_at")
    .eq("user_id", userId)
    .eq("payment_status", "confirmed");
  if (error) throw new Error(`read subscriptions failed: ${error.message}`);
  return (data ?? []) as SubscriptionRow[];
}

/** Per level: end of everything the student has paid for, or null if not subscribed. */
export type SubscriptionSummary = Record<GceLevel, Date | null>;

export async function getSubscriptionSummary(userId: string, now: Date): Promise<SubscriptionSummary> {
  const subs = await confirmedSubscriptions(userId);
  return {
    O_LEVEL: currentSubscriptionEnd(subs, "O_LEVEL", now),
    A_LEVEL: currentSubscriptionEnd(subs, "A_LEVEL", now),
  };
}

/**
 * Lets one payment of a student be confirmed at a time, across all servers.
 * Two at the same instant would both start from the same end date, and the
 * student would lose the days of one of them.
 */
async function waitForTurn(userId: string): Promise<void> {
  for (let i = 0; i < 25; i++) {
    if (await checkSharedRateLimit(`confirm-plan:${userId}`, 1, 3000)) return;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error("confirm subscription failed: too many payments at once");
}

/**
 * Turns received money into access. Only the call that moves the row out of
 * pending/failed sets the period, so the webhook and the polling fallback can
 * both run without extending it twice. Throws if the database refuses, so the
 * caller can try again.
 */
async function confirmSubscription(id: string): Promise<void> {
  const db = supabaseAdmin();
  const read = async () => {
    const { data, error } = await db.from("academy_subscriptions").select("id, user_id, level, plan, payment_status").eq("id", id).maybeSingle();
    if (error) throw new Error(`read subscription failed: ${error.message}`);
    return data && data.payment_status !== "confirmed" ? data : null;
  };
  const waiting = await read();
  if (!waiting) return;
  await waitForTurn(waiting.user_id);
  const sub = await read(); // may have been confirmed meanwhile
  if (!sub) return;

  const now = new Date();
  const currentEnd = currentSubscriptionEnd(await confirmedSubscriptions(sub.user_id), sub.level as GceLevel, now);
  const { startsAt, endsAt } = paidPeriod(sub.plan as AcademyPlanKey, now, currentEnd);
  const { error: updateError } = await db
    .from("academy_subscriptions")
    .update({
      payment_status: "confirmed",
      confirmed_at: now.toISOString(),
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
    })
    .eq("id", id)
    .in("payment_status", ["pending", "failed"]);
  if (updateError) throw new Error(`confirm subscription failed: ${updateError.message}`);
}

async function failSubscription(id: string): Promise<void> {
  await supabaseAdmin()
    .from("academy_subscriptions")
    .update({ payment_status: "failed" })
    .eq("id", id)
    .eq("payment_status", "pending");
}

/**
 * Applies the provider's answer to a subscription. Only money received for at
 * least the price opens it. Throws if the database refuses. Safe to repeat.
 */
export async function settleSubscription(id: string, remote: ProviderStatusResult): Promise<SubscriptionPaymentStatus> {
  if (remote.externalId !== id) return "pending";
  if (remote.status === "COMPLETED") {
    const { data: sub, error } = await supabaseAdmin()
      .from("academy_subscriptions")
      .select("id, amount_fcfa")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`read subscription failed: ${error.message}`);
    if (!sub) return "pending";
    // Written so that a missing or unreadable amount is refused too.
    if (!(remote.amount >= sub.amount_fcfa)) {
      console.error("[payment] amount below subscription price", id, remote.amount);
      return "pending";
    }
    await confirmSubscription(id);
    return "confirmed";
  }
  if (remote.status === "FAILED") {
    await failSubscription(id);
    return "failed";
  }
  return remote.status === "RETRY" ? "retry" : "pending";
}

interface PendingSubscription {
  id: string;
  payment_status: SubscriptionPaymentStatus;
  payment_reference: string | null;
}

/** Safety net when the webhook is late or lost: asks the provider directly. Safe to repeat. */
async function reconcileSubscription(sub: PendingSubscription): Promise<SubscriptionPaymentStatus> {
  if (sub.payment_status !== "pending" || !sub.payment_reference) return sub.payment_status;
  try {
    const remote = await askProvider(sub.payment_reference);
    if (remote) return await settleSubscription(sub.id, remote);
  } catch (e) {
    console.error("[payment] subscription status check failed", sub.id, e);
  }
  return "pending";
}

/** Status of one of the student's own payments, or null if it isn't theirs. */
export async function getOwnSubscriptionStatus(
  userId: string,
  id: string
): Promise<SubscriptionPaymentStatus | null> {
  const { data } = await supabaseAdmin()
    .from("academy_subscriptions")
    .select("id, user_id, payment_status, payment_reference")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.user_id !== userId) return null;
  return reconcileSubscription(data as PendingSubscription);
}

async function recentPending(userId: string): Promise<PendingSubscription[]> {
  const since = new Date(Date.now() - RECONCILE_WINDOW_MS).toISOString();
  const { data } = await supabaseAdmin()
    .from("academy_subscriptions")
    .select("id, payment_status, payment_reference")
    .eq("user_id", userId)
    .eq("payment_status", "pending")
    .not("payment_reference", "is", null)
    .gte("created_at", since)
    .order("created_at")
    .limit(10);
  return (data ?? []) as PendingSubscription[];
}

/** Settles payments whose page was closed too early. */
export async function reconcileUserSubscriptions(userId: string): Promise<void> {
  // One at a time: two payments confirmed together must stack, not overlap.
  for (const sub of await recentPending(userId)) await reconcileSubscription(sub);
}

/**
 * Before a new payment page: closes the ones opened earlier and never used,
 * so a student cannot pay twice by mistake nor use the same credit twice. A
 * payment already under way is left alone.
 */
async function closeUnusedLinks(userId: string): Promise<void> {
  const provider = getPaymentProvider();
  for (const sub of await recentPending(userId)) {
    try {
      const remote = await askProvider(sub.payment_reference!);
      if (!remote) continue;
      const status = await settleSubscription(sub.id, remote);
      if ((status === "pending" || status === "retry") && remote.idle && (await provider.cancel(sub.payment_reference!))) {
        await failSubscription(sub.id);
      }
    } catch (e) {
      console.error("[payment] unused link not closed", sub.id, e);
    }
  }
}

export type InitiateResult =
  | { ok: true; subscriptionId: string; confirmed: boolean; checkoutUrl: string | null }
  | { ok: false; status: 409 | 500 | 502; error: string };

/** Opens a payment page at the provider. The price always comes from the config. */
export async function initiateSubscription(params: {
  userId: string;
  level: GceLevel;
  plan: AcademyPlanKey;
  /** Our own address, to bring the student back after paying. */
  origin: string;
}): Promise<InitiateResult> {
  await closeUnusedLinks(params.userId);
  const now = new Date();
  const plan = ACADEMY_CONFIG.plans[params.plan];
  const priceFcfa = plan.priceFcfa[params.level];
  const endsAt = (await getSubscriptionSummary(params.userId, now))[params.level];
  if (!isPlanAvailable(params.plan, now, endsAt)) {
    return { ok: false, status: 409, error: `You already have ${LEVEL_LABEL[params.level]} access until the exam` };
  }

  const db = supabaseAdmin();
  const { data: sub, error } = await db
    .rpc("academy_start_subscription", {
      p_user: params.userId,
      p_level: params.level,
      p_plan: params.plan,
      p_price: priceFcfa,
      p_max_credit_percent: ACADEMY_CONFIG.referral.maxCreditPercent,
      p_reward_percent: ACADEMY_CONFIG.referral.rewardPercent,
      p_momo: "", // the student types it on the payment page
    })
    .single<{ id: string; amount_fcfa: number }>();
  if (error || !sub) return { ok: false, status: 500, error: "Could not start the payment" };

  let result;
  try {
    result = await getPaymentProvider().initiate({
      amountFcfa: sub.amount_fcfa,
      purchaseId: sub.id,
      userId: params.userId,
      returnUrl: `${params.origin}/pay/subscription/${sub.id}`,
      description: `GCE Papers Academy - ${LEVEL_LABEL[params.level]} - ${plan.label}`,
    });
  } catch {
    // No link was shown, so nobody can have paid.
    await failSubscription(sub.id);
    return {
      ok: false,
      status: 502,
      error: "The payment page could not be opened. Please try again in a moment.",
    };
  }

  // Only the reference: the webhook may already have set the status. Without
  // it a lost webhook could not be repaired, so the page is not opened.
  const { error: refError } = await db.from("academy_subscriptions").update({ payment_reference: result.reference }).eq("id", sub.id);
  if (refError) {
    console.error("[payment] subscription reference not saved", sub.id, refError.message);
    return { ok: false, status: 500, error: "Could not start the payment" };
  }
  if (result.confirmed) await confirmSubscription(sub.id);
  return { ok: true, subscriptionId: sub.id, confirmed: result.confirmed, checkoutUrl: result.checkoutUrl };
}
