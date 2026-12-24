import "server-only";
import { getPaymentProvider, type MomoOperator } from "@/lib/payment";
import { LEVEL_LABEL } from "@/lib/level";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { GceLevel } from "@/lib/types";
import { currentSubscriptionEnd, isPlanAvailable, paidPeriod, type SubscriptionRow } from "./access";
import { ACADEMY_CONFIG, type AcademyPlanKey } from "./config";

export type SubscriptionPaymentStatus = SubscriptionRow["payment_status"];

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
 * Turns received money into access. Only the call that moves the row out of
 * pending/failed sets the period, so the webhook and the polling fallback can
 * both run without extending it twice. Throws if the database refuses, so the
 * caller can try again.
 */
async function confirmSubscription(id: string, now: Date): Promise<void> {
  const db = supabaseAdmin();
  const { data: sub, error } = await db
    .from("academy_subscriptions")
    .select("id, user_id, level, plan, payment_status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`read subscription failed: ${error.message}`);
  if (!sub || sub.payment_status === "confirmed") return;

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

/** Signed KPAY webhook event whose externalId may be one of our subscriptions. */
export async function handleSubscriptionEvent(
  id: string,
  event: { event?: string; status?: string; amount: number }
): Promise<void> {
  const { data: sub, error } = await supabaseAdmin()
    .from("academy_subscriptions")
    .select("id, amount_fcfa")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`read subscription failed: ${error.message}`);
  if (!sub) return;

  if (event.event === "payment.completed" && event.status === "COMPLETED") {
    // Written so that a missing or unreadable amount is refused too.
    if (!(event.amount >= sub.amount_fcfa)) {
      console.error("[kpay] amount below subscription price", sub.id, event.amount);
      return;
    }
    await confirmSubscription(sub.id, new Date());
  } else if (event.event === "payment.failed" || event.event === "payment.cancelled") {
    await failSubscription(sub.id);
  }
}

interface PendingSubscription {
  id: string;
  payment_status: SubscriptionPaymentStatus;
  payment_reference: string | null;
  amount_fcfa: number;
}

/** Safety net when the webhook is late: asks KPAY directly. Safe to repeat. */
async function reconcileSubscription(sub: PendingSubscription): Promise<SubscriptionPaymentStatus> {
  if (sub.payment_status !== "pending" || !sub.payment_reference) return sub.payment_status;
  try {
    const remote = await getPaymentProvider().getStatus(sub.payment_reference);
    if (!remote || remote.externalId !== sub.id) return "pending";
    if (remote.status === "COMPLETED") {
      if (!(remote.amount >= sub.amount_fcfa)) {
        console.error("[kpay] amount below subscription price", sub.id, remote.amount);
        return "pending";
      }
      await confirmSubscription(sub.id, new Date());
      return "confirmed";
    }
    if (remote.status === "FAILED") {
      await failSubscription(sub.id);
      return "failed";
    }
  } catch (e) {
    console.error("[kpay] subscription status check failed", sub.id, e);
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
    .select("id, user_id, payment_status, payment_reference, amount_fcfa")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.user_id !== userId) return null;
  return reconcileSubscription(data as PendingSubscription);
}

/** Settles payments left pending in the last 48 h (page closed too early). */
export async function reconcileUserSubscriptions(userId: string): Promise<void> {
  const since = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const { data } = await supabaseAdmin()
    .from("academy_subscriptions")
    .select("id, payment_status, payment_reference, amount_fcfa")
    .eq("user_id", userId)
    .eq("payment_status", "pending")
    .not("payment_reference", "is", null)
    .gte("created_at", since)
    .order("created_at")
    .limit(5);
  // One at a time: two payments confirmed together must stack, not overlap.
  for (const sub of (data ?? []) as PendingSubscription[]) await reconcileSubscription(sub);
}

export type InitiateResult =
  | { ok: true; subscriptionId: string; confirmed: boolean }
  | { ok: false; status: 409 | 500 | 502; error: string };

/** Sends the Mobile Money request. The price always comes from the config. */
export async function initiateSubscription(params: {
  userId: string;
  level: GceLevel;
  plan: AcademyPlanKey;
  momoNumber: string;
  operator: MomoOperator;
}): Promise<InitiateResult> {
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
      p_momo: params.momoNumber,
    })
    .single<{ id: string; amount_fcfa: number }>();
  if (error || !sub) return { ok: false, status: 500, error: "Could not start the payment" };

  let result;
  try {
    result = await getPaymentProvider().initiate({
      amountFcfa: sub.amount_fcfa,
      purchaseId: sub.id,
      momoNumber: params.momoNumber,
      operator: params.operator,
      description: `GCE Papers Academy - ${LEVEL_LABEL[params.level]} - ${plan.label}`,
    });
  } catch {
    // If KPAY did take the payment after all, its webhook still unlocks it.
    await failSubscription(sub.id);
    return {
      ok: false,
      status: 502,
      error: "The payment request could not be sent. Check the number and the network (MTN or Orange), then try again.",
    };
  }

  // Only the reference: the webhook may already have set the status.
  const { error: refError } = await db.from("academy_subscriptions").update({ payment_reference: result.reference }).eq("id", sub.id);
  // Without it only the webhook can unlock the plan: leave a trace to act on.
  if (refError) console.error("[kpay] subscription reference not saved", sub.id, result.reference, refError.message);
  if (result.confirmed) await confirmSubscription(sub.id, new Date());
  return { ok: true, subscriptionId: sub.id, confirmed: result.confirmed };
}
