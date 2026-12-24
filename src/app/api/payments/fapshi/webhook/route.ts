import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { settleSubscription } from "@/lib/academy/subscriptionService";
import { getPaymentProvider } from "@/lib/payment";
import { settlePurchase } from "@/lib/payment/reconcile";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sameSecret(received: string | null, expected: string): boolean {
  if (!received) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(received), digest(expected));
}

/**
 * Fapshi announces that a payment changed. The message itself is never
 * believed: it only says which payment to look at. Its real status and amount
 * are then read from Fapshi with our own keys.
 */
export async function POST(request: Request) {
  const secret = process.env.FAPSHI_WEBHOOK_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "Not configured" }, { status: 500 });
  if (!sameSecret(request.headers.get("x-wh-secret"), secret)) {
    return NextResponse.json({ error: "Invalid secret" }, { status: 401 });
  }

  const payload = (await request.json().catch(() => null)) as { transId?: unknown } | null;
  const transId = payload?.transId;
  if (typeof transId !== "string" || !/^[\w-]{1,100}$/.test(transId)) {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  try {
    const remote = await getPaymentProvider().getStatus(transId);
    // Shown as an error in Fapshi's dashboard, where it can be sent again. The
    // site also asks by itself when the student comes back.
    if (!remote) return NextResponse.json({ error: "Try again" }, { status: 503 });
    if (!remote.externalId || !UUID.test(remote.externalId)) return NextResponse.json({ received: true });

    const { data: purchase, error } = await supabaseAdmin()
      .from("purchases")
      .select("id, amount_paid_fcfa")
      .eq("id", remote.externalId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (purchase) await settlePurchase(purchase, remote);
    else await settleSubscription(remote.externalId, remote);
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("[fapshi] webhook not applied", transId, e);
    return NextResponse.json({ error: "Try again" }, { status: 500 });
  }
}
