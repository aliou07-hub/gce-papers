import { NextResponse } from "next/server";
import { z } from "zod";
import { ACADEMY_CONFIG, type AcademyPlanKey } from "@/lib/academy/config";
import { initiateSubscription } from "@/lib/academy/subscriptionService";
import { getStudentSession } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rateLimit";

const bodySchema = z.object({
  level: z.enum(["O_LEVEL", "A_LEVEL"]),
  plan: z.enum(Object.keys(ACADEMY_CONFIG.plans) as [AcademyPlanKey, ...AcademyPlanKey[]]),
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

  const result = await initiateSubscription({
    userId: student.sub,
    level: parsed.data.level,
    plan: parsed.data.plan,
    origin: new URL(request.url).origin,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ subscriptionId: result.subscriptionId, confirmed: result.confirmed, checkoutUrl: result.checkoutUrl });
}
