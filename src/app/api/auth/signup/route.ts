import { cookies } from "next/headers";
import { z } from "zod";
import { readAuthRequest } from "@/lib/auth/authRequest";
import { normalizePhone } from "@/lib/auth/phone";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createStudentSession } from "@/lib/auth/session";
import { REFERRAL_CODE, REFERRAL_COOKIE } from "@/lib/referralLink";
import { supabaseAdmin } from "@/lib/supabase/server";
import { allowPasswordTry, checkSharedRateLimit, getClientIp } from "@/lib/rateLimit";

const bodySchema = z.object({
  phone: z.string().min(1).max(40),
  password: z.string().min(6, "Password must be at least 6 characters").max(200, "This password is too long"),
});

export async function POST(request: Request) {
  const { body, reply } = await readAuthRequest(request);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return reply(400, parsed.error.issues[0]?.message ?? "Invalid input");
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) {
    return reply(400, "Enter a valid Cameroon phone number, e.g. 6XXXXXXXX");
  }

  // Generous on purpose: a school, or a mobile network, shares one address.
  // Caps how many accounts one device can spin up per window — stops scripted mass signups.
  const ip = getClientIp(request);
  if (!(await checkSharedRateLimit(`signup:ip:${ip}`, 40, 30 * 60 * 1000))) {
    return reply(429, "Too many accounts created from this connection. Try again later.");
  }

  const supabase = supabaseAdmin();

  const { data: existing, error: lookupError } = await supabase
    .from("users")
    .select("id, phone_number, password_hash")
    .eq("phone_number", phone)
    .maybeSingle();

  if (lookupError) {
    console.error("[signup] Supabase lookup failed:", lookupError.message, lookupError);
    return reply(503, "The site is busy. Try again in a moment.");
  }

  if (existing) {
    // Same phone and same password: it is the owner, signing up again because
    // the first answer got lost on a weak network. Let them in.
    if ((await allowPasswordTry(phone)) && (await verifyPassword(parsed.data.password, existing.password_hash))) {
      await createStudentSession(existing);
      return reply(200);
    }
    return reply(409, "An account with this phone number already exists. Log in instead.");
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
    .select("id, phone_number, password_hash")
    .single();

  if (error || !user) {
    console.error("[signup] Supabase insert failed:", error?.message, error);
    return reply(500, "Could not create your account. Try again.");
  }

  await createStudentSession(user);
  cookieStore.delete(REFERRAL_COOKIE);

  return reply(200);
}
