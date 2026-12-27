import "server-only";
import { checkRateLimit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getPaymentProvider, type ProviderStatusResult } from "./index";

/** "retry" is only shown, never stored: refused once, the link still works. */
export type PurchaseStatus = "pending" | "confirmed" | "failed" | "retry";

interface PendingPurchase {
  id: string;
  payment_status: string;
  payment_reference: string | null;
  amount_paid_fcfa: number;
}

/** A link lives 24 hours; look further back so that a payment is never forgotten. */
export const RECONCILE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The provider's answer about one payment, asked at most 4 times a minute:
 * Fapshi allows 6, and the webhook needs its share. Null means "not known yet".
 */
export async function askProvider(reference: string): Promise<ProviderStatusResult | null> {
  if (!checkRateLimit(`pay-status:${reference}`, 4, 60_000)) return null;
  return getPaymentProvider().getStatus(reference);
}

/**
 * Applies the provider's answer to a paper purchase. Only money received for
 * at least the price unlocks it. Throws if the database refuses, so the
 * caller can try again. Safe to repeat.
 */
export async function settlePurchase(
  purchase: { id: string; amount_paid_fcfa: number },
  remote: ProviderStatusResult
): Promise<PurchaseStatus> {
  if (remote.externalId !== purchase.id) return "pending";
  const table = supabaseAdmin().from("purchases");
  if (remote.status === "COMPLETED") {
    // Written so that a missing or unreadable amount is refused too.
    if (!(remote.amount >= purchase.amount_paid_fcfa)) {
      console.error("[payment] amount below purchase price", purchase.id, remote.amount);
      return "pending";
    }
    const { error } = await table
      .update({ payment_status: "confirmed", confirmed_at: new Date().toISOString() })
      .eq("id", purchase.id)
      .in("payment_status", ["pending", "failed"]);
    if (error) throw new Error(error.message);
    return "confirmed";
  }
  if (remote.status === "FAILED") {
    await table.update({ payment_status: "failed" }).eq("id", purchase.id).eq("payment_status", "pending");
    return "failed";
  }
  return remote.status === "RETRY" ? "retry" : "pending";
}

/**
 * Makes sure a paid purchase is always delivered. Fapshi sends its webhook
 * once and never again, so every page that matters also asks Fapshi directly.
 */
export async function reconcilePurchase(purchase: PendingPurchase): Promise<PurchaseStatus> {
  if (purchase.payment_status !== "pending" || !purchase.payment_reference) {
    return purchase.payment_status as PurchaseStatus;
  }
  try {
    const remote = await askProvider(purchase.payment_reference);
    if (remote) return await settlePurchase(purchase, remote);
  } catch (e) {
    console.error("[payment] status check failed", purchase.id, e);
  }
  return "pending";
}

/** A payment link cannot be used after this. */
const LINK_LIFE_MS = 25 * 60 * 60 * 1000;
const OPENING_MS = 30 * 1000;
/** After this, a payment said to be under way is taken as abandoned. */
const UNDER_WAY_MS = 30 * 60 * 1000;

/**
 * Before a new payment page for a year: delivers a payment already received,
 * closes pages opened earlier and never used. "wait" means that an earlier
 * payment may still succeed, so paying again could charge the student twice.
 */
export async function clearEarlierPayments(userId: string, level: string, year: number): Promise<"free" | "wait"> {
  const { data, error } = await supabaseAdmin()
    .from("purchases")
    .select("id, payment_status, payment_reference, amount_paid_fcfa, created_at")
    .eq("user_id", userId)
    .eq("bundle_level", level)
    .eq("bundle_year", year)
    .eq("payment_status", "pending")
    .gte("created_at", new Date(Date.now() - LINK_LIFE_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`read pending purchases failed: ${error.message}`);

  const results = await Promise.all(
    (data ?? []).map(async (purchase) => {
      const underWay = Date.now() - Date.parse(purchase.created_at) < UNDER_WAY_MS ? "wait" : "free";
      // Its page is opening right now, or never opened: without a page nobody can have paid.
      if (!purchase.payment_reference) return Date.now() - Date.parse(purchase.created_at) < OPENING_MS ? "wait" : "free";
      try {
        const remote = await askProvider(purchase.payment_reference);
        if (!remote) return "wait";
        const status = await settlePurchase(purchase, remote);
        if (status === "confirmed" || status === "failed") return "free";
        // Money received but below the price: never invite to pay again, someone must look.
        if (remote.status === "COMPLETED") return "wait";
        if (!remote.idle) return underWay;
        // Refused by the provider: the student may have paid at this very moment.
        if (!(await getPaymentProvider().cancel(purchase.payment_reference))) return "wait";
        await supabaseAdmin().from("purchases").update({ payment_status: "failed" }).eq("id", purchase.id).eq("payment_status", "pending");
        return "free";
      } catch (e) {
        console.error("[payment] earlier payment not checked", purchase.id, e);
        return "wait";
      }
    })
  );
  return results.includes("wait") ? "wait" : "free";
}

/** Reconciles every recent pending purchase of one student (used by My Purchases). */
export async function reconcileUserPurchases(userId: string): Promise<void> {
  const since = new Date(Date.now() - RECONCILE_WINDOW_MS).toISOString();
  const { data } = await supabaseAdmin()
    .from("purchases")
    .select("id, payment_status, payment_reference, amount_paid_fcfa")
    .eq("user_id", userId)
    .eq("payment_status", "pending")
    .not("payment_reference", "is", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(10);
  await Promise.all((data ?? []).map(reconcilePurchase));
}
