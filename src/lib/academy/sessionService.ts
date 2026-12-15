import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { decideSessionAccess, hasActiveSubscription, type SubscriptionRow } from "./access";
import { QUESTION_WITH_ANSWER_COLUMNS } from "./repo";
import { computeSessionResult, countFreeQuestionsUsed, pickQuestions, type SessionResult } from "./sessionLogic";
import { applyActivity, displayedStreak } from "./streak";
import { toStudentQuestion, type StudentQuestion } from "./studentQuestion";
import { feedbackFor, type AnswerFeedback, type QuestionWithAnswer } from "./submitAnswer";

export interface AcademySubject {
  id: string;
  level: "O_LEVEL" | "A_LEVEL";
  name: string;
  is_published: boolean;
}

/** Published subjects for students; admins (preview) also see hidden ones. */
export async function listSubjects(preview: boolean): Promise<AcademySubject[]> {
  let query = supabaseAdmin()
    .from("academy_subjects")
    .select("id, level, name, is_published")
    .order("level")
    .order("sort_order");
  if (!preview) query = query.eq("is_published", true);
  const { data } = await query;
  return data ?? [];
}

export async function getSubject(subjectId: string, preview: boolean): Promise<AcademySubject | null> {
  const { data } = await supabaseAdmin()
    .from("academy_subjects")
    .select("id, level, name, is_published")
    .eq("id", subjectId)
    .maybeSingle();
  if (!data || (!data.is_published && !preview)) return null;
  return data;
}

export async function isSubscribed(userId: string, now: Date): Promise<boolean> {
  const { data } = await supabaseAdmin()
    .from("academy_subscriptions")
    .select("payment_status, starts_at, ends_at")
    .eq("user_id", userId)
    .eq("payment_status", "confirmed");
  return hasActiveSubscription((data ?? []) as SubscriptionRow[], now);
}

export type StartResult =
  | { ok: true; sessionId: string }
  | { ok: false; status: 403 | 404 | 409; error: string; reason?: "free_allowance_used" | "no_questions" | "no_mistakes" };

/**
 * Creates a practice session. The server chooses the questions; the client
 * only says which subject (or which finished session's mistakes to retry).
 */
export async function startSession(params: {
  userId: string;
  subjectId: string;
  preview: boolean;
  retryFromSessionId?: string;
  now: Date;
}): Promise<StartResult> {
  const db = supabaseAdmin();
  const subject = await getSubject(params.subjectId, params.preview);
  if (!subject) return { ok: false, status: 404, error: "Subject not found" };
  // Admin preview is only needed (and only used) for hidden subjects.
  const isPreview = params.preview && !subject.is_published;

  // Retry the mistakes of one of the student's own finished sessions.
  if (params.retryFromSessionId) {
    const { data: from } = await db
      .from("academy_sessions")
      .select("id, user_id, subject_id, status, is_free, is_preview")
      .eq("id", params.retryFromSessionId)
      .maybeSingle();
    if (!from || from.user_id !== params.userId || from.subject_id !== subject.id) {
      return { ok: false, status: 404, error: "Session not found" };
    }
    const { data: wrong } = await db
      .from("academy_attempts")
      .select("question_id")
      .eq("session_id", from.id)
      .eq("is_correct", false);
    const ids = [...new Set((wrong ?? []).map((w) => w.question_id as string))];
    if (ids.length === 0) return { ok: false, status: 409, error: "No mistakes to retry", reason: "no_mistakes" };
    // Questions the student already saw: never counts against the free allowance again.
    const { data: created, error } = await db
      .from("academy_sessions")
      .insert({
        user_id: params.userId,
        subject_id: subject.id,
        mode: "review_mistakes",
        question_ids: ids,
        is_free: from.is_free,
        is_preview: from.is_preview,
      })
      .select("id")
      .single();
    if (error || !created) throw new Error(`create session failed: ${error?.message}`);
    return { ok: true, sessionId: created.id };
  }

  const subscribed = isPreview || (await isSubscribed(params.userId, params.now));
  let freeUsed = 0;
  if (!subscribed) {
    const { data: freeSessions } = await db
      .from("academy_sessions")
      .select("question_ids")
      .eq("user_id", params.userId)
      .eq("subject_id", subject.id)
      .eq("is_free", true)
      .eq("mode", "practice");
    freeUsed = countFreeQuestionsUsed(freeSessions ?? []);
  }
  const access = decideSessionAccess({ subscribed, freeQuestionsUsedInSubject: freeUsed });
  if (!access.allowed) {
    return { ok: false, status: 403, error: "You have used your free questions for this subject", reason: "free_allowance_used" };
  }

  let pool = db.from("academy_questions").select("id").eq("subject_id", subject.id).limit(2000);
  pool = isPreview ? pool.in("review_status", ["approved", "draft", "needs_review"]) : pool.eq("review_status", "approved");
  const { data: poolRows } = await pool;
  const poolIds = (poolRows ?? []).map((r) => r.id as string);
  if (poolIds.length === 0) return { ok: false, status: 409, error: "No questions yet for this subject", reason: "no_questions" };

  const { data: mastered } = await db
    .from("academy_attempts")
    .select("question_id")
    .eq("user_id", params.userId)
    .eq("subject_id", subject.id)
    .eq("is_correct", true);
  const masteredIds = new Set((mastered ?? []).map((m) => m.question_id as string));

  // A free student is never served the same free question twice.
  let candidates = poolIds;
  if (access.isFree) {
    const { data: freeSessions } = await db
      .from("academy_sessions")
      .select("question_ids")
      .eq("user_id", params.userId)
      .eq("subject_id", subject.id)
      .eq("is_free", true);
    const seen = new Set((freeSessions ?? []).flatMap((s) => s.question_ids as string[]));
    candidates = poolIds.filter((id) => !seen.has(id));
  }
  const questionIds = pickQuestions(candidates, masteredIds, access.sessionSize);
  if (questionIds.length === 0) return { ok: false, status: 409, error: "No new questions available", reason: "no_questions" };

  const { data: created, error } = await db
    .from("academy_sessions")
    .insert({
      user_id: params.userId,
      subject_id: subject.id,
      mode: "practice",
      question_ids: questionIds,
      is_free: access.isFree,
      is_preview: isPreview,
    })
    .select("id")
    .single();
  if (error || !created) throw new Error(`create session failed: ${error?.message}`);
  return { ok: true, sessionId: created.id };
}

export interface SessionView {
  id: string;
  subjectId: string;
  subjectName: string;
  mode: string;
  status: string;
  isPreview: boolean;
  questions: StudentQuestion[];
  /** Feedback for questions already answered (to resume after a reload). */
  answered: Record<string, AnswerFeedback & { selectedOptionId: string | null; numericAnswer: number | null }>;
  result: (SessionResult & { streak: number; newStreakDay: boolean }) | null;
}

/** Everything the session page needs. Correct answers only for questions already answered. */
export async function getSessionView(userId: string, sessionId: string, now: Date): Promise<SessionView | null> {
  const db = supabaseAdmin();
  const { data: session } = await db
    .from("academy_sessions")
    .select("id, user_id, subject_id, mode, status, question_ids, is_preview, xp_earned, academy_subjects(name)")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session || session.user_id !== userId) return null;

  const ids = session.question_ids as string[];
  const [{ data: rows }, { data: attempts }] = await Promise.all([
    db.from("academy_questions").select(QUESTION_WITH_ANSWER_COLUMNS).in("id", ids),
    db
      .from("academy_attempts")
      .select("question_id, is_correct, self_checked, selected_option_id, numeric_answer")
      .eq("session_id", session.id),
  ]);
  const byId = new Map(((rows ?? []) as unknown as (QuestionWithAnswer & { text: string; review_status: string; options: { id: string; label: string; text: string; sort_order: number; is_correct: boolean }[] })[]).map((q) => [q.id, q]));

  // Keep the session's order; drop anything no longer visible (e.g. a question rejected meanwhile).
  const visible = ids
    .map((id) => byId.get(id))
    .filter((q): q is NonNullable<typeof q> => !!q && (session.is_preview || q.review_status === "approved"));

  const answered: SessionView["answered"] = {};
  for (const a of attempts ?? []) {
    const q = byId.get(a.question_id);
    if (!q) continue;
    answered[a.question_id] = {
      ...feedbackFor(q, a.is_correct),
      selectedOptionId: a.selected_option_id,
      numericAnswer: a.numeric_answer === null ? null : Number(a.numeric_answer),
    };
  }

  let result: SessionView["result"] = null;
  if (session.status === "completed") {
    const r = computeSessionResult(attempts ?? []);
    const { data: streak } = await db
      .from("academy_streaks")
      .select("current_streak, longest_streak, last_active_date")
      .eq("user_id", userId)
      .maybeSingle();
    result = { ...r, xp: session.xp_earned, streak: streak ? displayedStreak(streak, now) : 0, newStreakDay: false };
  }

  const subjectRel = session.academy_subjects as unknown as { name: string } | null;
  return {
    id: session.id,
    subjectId: session.subject_id,
    subjectName: subjectRel?.name ?? "",
    mode: session.mode,
    status: session.status,
    isPreview: session.is_preview,
    questions: visible.map((q) => toStudentQuestion(q)),
    answered,
    result,
  };
}

export type CompleteResult =
  | { ok: true; result: SessionResult & { streak: number; newStreakDay: boolean; longestStreak: number } }
  | { ok: false; status: 404 | 409; error: string };

/**
 * Finishes a session once every question is answered: score, XP and the
 * daily streak (Douala day) are computed on the server. Idempotent.
 */
export async function completeSession(userId: string, sessionId: string, now: Date): Promise<CompleteResult> {
  const db = supabaseAdmin();
  const { data: session } = await db
    .from("academy_sessions")
    .select("id, user_id, status, question_ids")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session || session.user_id !== userId) return { ok: false, status: 404, error: "Session not found" };

  const { data: attempts } = await db
    .from("academy_attempts")
    .select("question_id, is_correct, self_checked")
    .eq("session_id", session.id);
  const result = computeSessionResult(attempts ?? []);

  const { data: streakRow } = await db
    .from("academy_streaks")
    .select("current_streak, longest_streak, last_active_date, xp_total")
    .eq("user_id", userId)
    .maybeSingle();

  if (session.status === "completed") {
    const s = streakRow ?? { current_streak: 0, longest_streak: 0, last_active_date: null };
    return { ok: true, result: { ...result, streak: displayedStreak(s, now), newStreakDay: false, longestStreak: s.longest_streak } };
  }
  if ((attempts ?? []).length < (session.question_ids as string[]).length) {
    return { ok: false, status: 409, error: "Answer every question first" };
  }

  // Only the request that flips active -> completed awards XP and streak.
  const { data: flipped } = await db
    .from("academy_sessions")
    .update({ status: "completed", completed_at: now.toISOString(), correct_count: result.correct, xp_earned: result.xp })
    .eq("id", session.id)
    .eq("status", "active")
    .select("id");
  const state = streakRow ?? { current_streak: 0, longest_streak: 0, last_active_date: null, xp_total: 0 };
  if (!flipped || flipped.length === 0) {
    return { ok: true, result: { ...result, streak: displayedStreak(state, now), newStreakDay: false, longestStreak: state.longest_streak } };
  }

  const update = applyActivity(state, now);
  await db.from("academy_streaks").upsert({
    user_id: userId,
    current_streak: update.current_streak,
    longest_streak: update.longest_streak,
    last_active_date: update.last_active_date,
    xp_total: (state.xp_total ?? 0) + result.xp,
    updated_at: now.toISOString(),
  });

  return {
    ok: true,
    result: { ...result, streak: update.current_streak, newStreakDay: update.newStreakDay, longestStreak: update.longest_streak },
  };
}

