import { NextResponse } from "next/server";
import { getOwnSubscriptionStatus } from "@/lib/academy/subscriptionService";
import { getStudentSession } from "@/lib/auth/session";

/** Polled while the student approves the payment on their phone. */
export async function GET(_request: Request, { params }: { params: Promise<{ subscriptionId: string }> }) {
  const student = await getStudentSession();
  if (!student) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { subscriptionId } = await params;
  const status = await getOwnSubscriptionStatus(student.sub, subscriptionId);
  if (!status) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ status }, { headers: { "Cache-Control": "private, no-store" } });
}
