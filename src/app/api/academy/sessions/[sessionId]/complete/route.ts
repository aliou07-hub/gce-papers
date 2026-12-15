import { NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { completeSession } from "@/lib/academy/sessionService";

/** Finishes a session: score, XP and streak are computed on the server. */
export async function POST(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const student = await getStudentSession();
  if (!student) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { sessionId } = await params;
  if (!z.string().uuid().safeParse(sessionId).success) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const outcome = await completeSession(student.sub, sessionId, new Date());
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json(outcome.result, { headers: { "Cache-Control": "private, no-store" } });
}
