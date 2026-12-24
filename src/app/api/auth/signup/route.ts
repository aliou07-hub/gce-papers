import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizePhone } from "@/lib/auth/phone";
import { hashPassword } from "@/lib/auth/password";
import { createStudentSession } from "@/lib/auth/session";
import { REFERRAL_CODE, REFERRAL_COOKIE } from "@/lib/referralLink";
import { supabaseAdmin } from "@/lib/supabase/server";
import { checkSharedRateLimit, getClientIp } from "@/lib/rateLimit";

const bodySchema = z.object({
  phone: z.string().min(1),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) {
    return NextResponse.json(
      { error: "Enter a valid Cameroon phone number, e.g. 6XXXXXXXX" },
      { status: 400 }
    );
  }

  // Generous on purpose: a school, or a mobile network, shares one address.
  // Caps how many accounts one device can spin up per window — stops scripted mass signups.
  const ip = getClientIp(request);
  if (!(await checkSharedRateLimit(`signup:ip:${ip}`, 40, 30 * 60 * 1000))) {
    return NextResponse.json(
      { error: "Too many accounts created from this connection. Try again later." },
      { status: 429 }
    );
  }

  const supabase = supabaseAdmin();

  const { data: existing, error: lookupError } = await supabase
    .from("users")
    .select("id")
    .eq("phone_number", phone)
    .maybeSingle();

  if (lookupError) {
    console.error("[signup] Supabase lookup failed:", lookupError.message, lookupError);
  }

  if (existing) {
    return NextResponse.json(
      { error: "An account with this phone number already exists" },
      { status: 409 }
    );
  }

  const password_hash = await hashPassword(parsed.data.password);

  // Invited by a friend? Decided once, here, and never changed afterwards.
  const cookieStore = await cookies();
  const code = cookieStore.get(REFERRAL_COOKIE)?.value;
  const { data: referrer } =
    code && REFERRAL_CODE.test(code)
      ? await supabase.from("users").select("id").eq("referral_code", code).maybeSingle()
      : { data: null };

  const { data: user, error } = await supabase
    .from("users")
    .insert({ phone_number: phone, password_hash, referred_by: referrer?.id ?? null })
    .select("id, phone_number")
    .single();

  if (error || !user) {
    console.error("[signup] Supabase insert failed:", error?.message, error);
    return NextResponse.json({ error: "Could not create account" }, { status: 500 });
  }

  await createStudentSession(user);
  cookieStore.delete(REFERRAL_COOKIE);

  return NextResponse.json({ ok: true });
}
