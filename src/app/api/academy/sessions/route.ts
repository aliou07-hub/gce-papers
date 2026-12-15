import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rateLimit";
import { startSession } from "@/lib/academy/sessionService";

const bodySchema = z.object({
  subjectId: z.string().uuid(),
  retryFromSessionId: z.string().uuid().optional(),
});

/** Starts a practice session. The server picks the questions. */
export async function POST(request: Request) {
  const student = await getStudentSession();
  if (!student) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  if (!checkRateLimit(`academy-start:${student.sub}`, 20, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many sessions started. Wait a moment." }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  // Signed in as admin on the same device = may preview hidden subjects and draft questions.
  const preview = !!(await getAdminSession());

  const result = await startSession({
    userId: student.sub,
    subjectId: parsed.data.subjectId,
    retryFromSessionId: parsed.data.retryFromSessionId,
    preview,
    now: new Date(),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error, reason: result.reason ?? null }, { status: result.status });
  }
  return NextResponse.json({ sessionId: result.sessionId }, { headers: { "Cache-Control": "private, no-store" } });
}
