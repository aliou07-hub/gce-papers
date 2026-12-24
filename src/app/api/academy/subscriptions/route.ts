import { NextResponse } from "next/server";
import { z } from "zod";
import { ACADEMY_CONFIG, type AcademyPlanKey } from "@/lib/academy/config";
import { initiateSubscription } from "@/lib/academy/subscriptionService";
import { normalizePhone } from "@/lib/auth/phone";
import { getStudentSession } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rateLimit";

const bodySchema = z.object({
  level: z.enum(["O_LEVEL", "A_LEVEL"]),
  plan: z.enum(Object.keys(ACADEMY_CONFIG.plans) as [AcademyPlanKey, ...AcademyPlanKey[]]),
  momoNumber: z.string().min(1).max(30),
  operator: z.enum(["MTN", "ORANGE"]),
});

/** Starts an Academy subscription payment. The client never sends a price. */
export async function POST(request: Request) {
  const student = await getStudentSession();
  if (!student) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  if (!checkRateLimit(`academy-subscribe:${student.sub}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts. Wait a moment and try again." }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const momoNumber = normalizePhone(parsed.data.momoNumber);
  if (!momoNumber) {
    return NextResponse.json(
      { error: "Enter a valid Mobile Money number (9 digits, e.g. 6XX XXX XXX)" },
      { status: 400 }
    );
  }

  const result = await initiateSubscription({
    userId: student.sub,
    level: parsed.data.level,
    plan: parsed.data.plan,
    momoNumber,
    operator: parsed.data.operator,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ subscriptionId: result.subscriptionId, confirmed: result.confirmed });
}
