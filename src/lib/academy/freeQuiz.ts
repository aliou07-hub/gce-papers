import "server-only";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/server";
import { ACADEMY_CONFIG } from "./config";

/**
 * The free quizzes of a new account, in the subjects of the student's choice.
 * The database enforces the same limits (trigger academy_free_quiz: accounts
 * that have the gift, 5 quizzes in all, 5 questions each), so nothing here can
 * be bypassed to get more.
 */
export interface FreeQuizzes {
  /** False for accounts made before the gift existed. */
  given: boolean;
  /** Quizzes that can still be started. */
  left: number;
  /** Started and not finished: always possible to go back to them. */
  open: { sessionId: string; subjectId: string; subjectName: string }[];
}

/** Which account used the gift on this device: a second account on the same phone gets none. */
const DEVICE_COOKIE = "gce_free_quiz";

export async function getFreeQuizzes(userId: string): Promise<FreeQuizzes> {
  const db = supabaseAdmin();
  const [store, userRes, sessionRes] = await Promise.all([
    cookies(),
    db.from("users").select("free_quiz").eq("id", userId).maybeSingle(),
    db
      .from("academy_sessions")
      .select("id, status, subject_id, academy_subjects(name)")
      .eq("user_id", userId)
      .eq("is_free", true)
      .eq("is_preview", false)
      .order("started_at", { ascending: false }),
  ]);
  // Never hand out more quizzes because the used ones could not be read.
  const error = userRes.error ?? sessionRes.error;
  if (error) throw new Error(`read free quizzes failed: ${error.message}`);

  const sessions = sessionRes.data ?? [];
  const given = Boolean(userRes.data?.free_quiz);
  const device = store.get(DEVICE_COOKIE)?.value;
  const mayStart = given && (!device || device === userId);
  return {
    given,
    left: mayStart ? Math.max(0, ACADEMY_CONFIG.free.quizzes - sessions.length) : 0,
    open: given
      ? sessions
          .filter((s) => s.status === "active")
          .map((s) => ({
            sessionId: s.id,
            subjectId: s.subject_id,
            subjectName: (s.academy_subjects as unknown as { name: string }).name,
          }))
      : [],
  };
}

/** Only from an API route: pages cannot set cookies. */
export async function markDeviceFreeQuizzes(userId: string): Promise<void> {
  (await cookies()).set(DEVICE_COOKIE, userId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  });
}
