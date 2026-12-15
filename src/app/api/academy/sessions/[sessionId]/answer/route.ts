import { NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rateLimit";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { submitAnswer } from "@/lib/academy/submitAnswer";
import { supabaseAnswerRepo } from "@/lib/academy/repo";

const bodySchema = z.object({
  questionId: z.string().uuid(),
  answer: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("option"), optionId: z.string().uuid() }),
    z.object({ kind: z.literal("numeric"), value: z.string().max(40) }),
    // Long (written) question: "show me the solution" — locked like any answer, never graded.
    z.object({ kind: z.literal("self_check") }),
  ]),
});

/**
 * Server-side answer check. The browser sends only what the student chose;
 * the correct answer is looked up here and revealed in the response only
 * after the attempt is stored (and locked) in the database.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const student = await getStudentSession();
  if (!student) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  // Fast in-memory guard per server instance; the per-user count in the
  // database (inside submitAnswer) is the limit that holds across instances.
  const { perMinute, windowMs } = ACADEMY_CONFIG.answerRateLimit;
  if (!checkRateLimit(`academy-answer:${student.sub}`, perMinute, windowMs)) {
    return NextResponse.json({ error: "Slow down a little, then continue." }, { status: 429 });
  }

  const { sessionId } = await params;
  if (!z.string().uuid().safeParse(sessionId).success) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const result = await submitAnswer(supabaseAnswerRepo(), {
    userId: student.sub,
    sessionId,
    questionId: parsed.data.questionId,
    submission: parsed.data.answer,
    now: new Date(),
  });

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
