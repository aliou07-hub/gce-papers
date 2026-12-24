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
