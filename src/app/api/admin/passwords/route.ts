import { randomInt } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "@/lib/auth/password";
import { normalizePhone } from "@/lib/auth/phone";
import { getAdminSession } from "@/lib/auth/session";
import { checkSharedRateLimit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabase/server";

const bodySchema = z.object({ phone: z.string().min(1), action: z.enum(["find", "reset"]) });

/** Easy to read out and to type for a child. */
const WORDS = ["mango", "tiger", "river", "banana", "lion", "orange", "pencil", "rocket", "garden", "monkey", "sugar", "table", "yellow", "water", "bridge", "market"];
const newPassword = () => WORDS[randomInt(WORDS.length)] + String(randomInt(1_000_000)).padStart(6, "0");

/**
 * Forgotten passwords. "find" shows what helps to check that the person
 * asking really owns the account; "reset" sets a new random password and signs out every phone. The
 * phone number is in the body, never in an address that gets logged.
 */
export async function POST(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  const phone = parsed.success ? normalizePhone(parsed.data.phone) : null;
  if (!parsed.success || !phone) return NextResponse.json({ error: "Enter a valid phone number, e.g. 6XXXXXXXX" }, { status: 400 });

  if (!(await checkSharedRateLimit(`admin-passwords:${admin.sub}`, 60, 10 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many requests. Wait a few minutes." }, { status: 429 });
  }

  const db = supabaseAdmin();
  const { data: user, error } = await db.from("users").select("id, created_at").eq("phone_number", phone).maybeSingle();
  if (error) {
    console.error("[admin passwords] lookup failed:", error.message);
    return NextResponse.json({ error: "Could not search. Try again." }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "No account with this phone number" }, { status: 404 });

  if (parsed.data.action === "reset") {
    const password = newPassword();
    const { error: saveError } = await db.from("users").update({ password_hash: await hashPassword(password) }).eq("id", user.id);
    if (saveError) {
      console.error("[admin passwords] reset failed:", saveError.message);
      return NextResponse.json({ error: "Could not change the password. Try again." }, { status: 500 });
    }
    console.log(`[admin passwords] ${admin.username} reset the password of user ${user.id}`);
    return NextResponse.json({ password });
  }

  const paid = (table: "purchases" | "academy_subscriptions", amount: string) =>
    db.from(table).select(`${amount}, created_at`).eq("user_id", user.id).eq("payment_status", "confirmed").returns<Record<string, string | number>[]>();
  const [papers, plans] = await Promise.all([paid("purchases", "amount_paid_fcfa"), paid("academy_subscriptions", "amount_fcfa")]);
  const payments = [...(papers.data ?? []), ...(plans.data ?? [])]
    .map((r) => ({ amountFcfa: Number(r.amount_paid_fcfa ?? r.amount_fcfa), date: String(r.created_at) }))
    .sort((a, b) => b.date.localeCompare(a.date));

  return NextResponse.json({ phone, createdAt: user.created_at, payments: payments.length, lastPayment: payments[0] ?? null });
}
