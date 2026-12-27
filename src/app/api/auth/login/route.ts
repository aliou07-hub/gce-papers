import { z } from "zod";
import { readAuthRequest } from "@/lib/auth/authRequest";
import { normalizePhone } from "@/lib/auth/phone";
import { verifyPassword } from "@/lib/auth/password";
import { createStudentSession } from "@/lib/auth/session";
import { supabaseAdmin } from "@/lib/supabase/server";
import { allowPasswordTry, checkSharedRateLimit, getClientIp } from "@/lib/rateLimit";
import type { DbUser } from "@/lib/types";

const bodySchema = z.object({
  phone: z.string().min(1).max(40),
  password: z.string().min(1).max(200),
});

export async function POST(request: Request) {
  const { body, reply } = await readAuthRequest(request);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return reply(400, "Enter your phone number and your password");

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return reply(400, "Enter a valid phone number");

  // Per-account lock (survives IP changes) and a looser per-IP cap (slows down account enumeration).
  const allowed = await Promise.all([
    allowPasswordTry(phone),
    checkSharedRateLimit(`login:ip:${getClientIp(request)}`, 100, 10 * 60 * 1000),
  ]);
  if (allowed.includes(false)) return reply(429, "Too many attempts. Wait a few minutes and try again.");

  const { data: user, error } = await supabaseAdmin()
    .from("users")
    .select("*")
    .eq("phone_number", phone)
    .maybeSingle<DbUser>();

  // Never tell a student the password is wrong when we could not check it.
  if (error) {
    console.error("[login] user lookup failed:", error.message);
    return reply(503, "The site is busy. Try again in a moment.");
  }

  if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
    return reply(401, "Incorrect phone number or password");
  }

  await createStudentSession(user);
  return reply(200);
}
