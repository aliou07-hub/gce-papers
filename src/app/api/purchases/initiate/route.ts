import { NextResponse } from "next/server";
import { getAccess } from "@/lib/access";
import { getStudentSession } from "@/lib/auth/session";
import { checkoutQuerySchema, resolveCheckoutQuote } from "@/lib/checkoutQuote";
import { getPaymentProvider } from "@/lib/payment";
import { clearEarlierPayments } from "@/lib/payment/reconcile";
import { supabaseAdmin } from "@/lib/supabase/server";
import { checkRateLimit, checkSharedRateLimit } from "@/lib/rateLimit";

export async function POST(request: Request) {
  const session = await getStudentSession();
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  // Signed-in already, so this just stops one account from spamming purchase rows.
  if (!checkRateLimit(`purchase:user:${session.sub}`, 20, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts. Wait a moment and try again." }, { status: 429 });
  }

  const parsed = checkoutQuerySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const quote = await resolveCheckoutQuote(parsed.data);
  if (!quote) {
    return NextResponse.json({ error: "This item is not available" }, { status: 404 });
  }

  // Tapped twice, or on two phones at once: one payment page only.
  if (!(await checkSharedRateLimit(`buy:${session.sub}:${parsed.data.level}:${parsed.data.year}`, 1, 4000))) {
    return NextResponse.json({ error: "The payment page is already opening. Wait a few seconds." }, { status: 429 });
  }

  // Never let a student pay twice for the same year: first look at what they already started.
  if ((await clearEarlierPayments(session.sub, parsed.data.level, parsed.data.year)) === "wait") {
    return NextResponse.json(
      { error: "We are still checking your last payment. Do not pay again: wait one minute, then look in My papers." },
      { status: 409 }
    );
  }
  if ((await getAccess(session.sub)).hasYear(parsed.data.level, parsed.data.year)) {
    return NextResponse.json({ error: "You already have this year. Open it in My papers." }, { status: 409 });
  }

  const supabase = supabaseAdmin();

  const { data: purchase, error: insertError } = await supabase
    .from("purchases")
    .insert({
      user_id: session.sub,
      bundle_level: parsed.data.level,
      bundle_year: parsed.data.year,
      amount_paid_fcfa: quote.amountFcfa,
      payment_status: "pending",
      momo_number: "", // the student types it on the payment page
    })
    .select("id")
    .single();

  if (insertError || !purchase) {
    return NextResponse.json({ error: "Could not start purchase" }, { status: 500 });
  }

  try {
    const provider = getPaymentProvider();
    const result = await provider.initiate({
      amountFcfa: quote.amountFcfa,
      purchaseId: purchase.id,
      userId: session.sub,
      returnUrl: `${new URL(request.url).origin}/pay/purchase/${purchase.id}`,
      description: `GCE Papers - ${quote.label}`,
    });

    // Only store the reference: never overwrite a status the webhook may
    // already have set. Without it a lost webhook could not be repaired, so the
    // payment page is not opened.
    const { error: refError } = await supabase
      .from("purchases")
      .update(
        result.confirmed
          ? {
              payment_status: "confirmed",
              payment_reference: result.reference,
              confirmed_at: new Date().toISOString(),
            }
          : { payment_reference: result.reference }
      )
      .eq("id", purchase.id);
    if (refError) throw new Error(refError.message);

    return NextResponse.json({
      purchaseId: purchase.id,
      confirmed: result.confirmed,
      checkoutUrl: result.checkoutUrl,
      label: quote.label,
      amountFcfa: quote.amountFcfa,
    });
  } catch {
    await supabase
      .from("purchases")
      .update({ payment_status: "failed" })
      .eq("id", purchase.id)
      .eq("payment_status", "pending");
    return NextResponse.json(
      {
        error: "The payment page could not be opened. Please try again in a moment.",
      },
      { status: 502 }
    );
  }
}
