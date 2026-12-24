import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { GceLevel } from "@/lib/types";
import { decideSessionAccess, FREE_QUESTIONS, mayContinueSession } from "./access";
import { ACADEMY_CONFIG } from "./config";
import { isSubscribed, QUESTION_WITH_ANSWER_COLUMNS } from "./repo";
import { computeSessionResult, countFreeQuestionsUsed, reachedReport, type SessionResult } from "./sessionLogic";
import { getProgress } from "./progressService";
import { applyActivity, displayedStreak } from "./streak";
import { toStudentQuestion, type StudentQuestion } from "./studentQuestion";
import { feedbackFor, type AnswerFeedback, type QuestionWithAnswer } from "./submitAnswer";

export interface AcademySubject {
  id: string;
  level: GceLevel;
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

/** How many of these questions a student can still see (one may have been withdrawn meanwhile). */
async function countUsable(ids: string[], isPreview: boolean): Promise<number> {
  let query = supabaseAdmin().from("academy_questions").select("id", { count: "exact", head: true }).in("id", ids);
  query = isPreview ? query.neq("review_status", "rejected") : query.eq("review_status", "approved");
  const { count, error } = await query;
  if (error) throw new Error(`count questions failed: ${error.message}`);
  return count ?? 0;
}

/** Where the student stands in the subject, shown after each series. */
export interface SeriesProgress {
  /** Series finished in the current block of 50, e.g. 2 of 5. */
  answeredInBlock: number;
  /** Number of the 50-question result this series has just completed. */
  report: number | null;
  done: number;
  total: number;
}

async function seriesProgress(userId: string, subjectId: string, mode: string, justAnswered: number): Promise<SeriesProgress | null> {
  if (mode !== "practice") return null;
  const p = (await getProgress(userId)).get(subjectId);
  if (!p) return null;
  return {
    answeredInBlock: p.answered % ACADEMY_CONFIG.session.reportEvery,
    report: reachedReport(p.answered - justAnswered, p.answered),
    done: p.done,
    total: p.total,
  };
}

export type StartResult =
  | { ok: true; sessionId: string }
  | { ok: false; status: 403 | 404 | 409; error: string; reason?: "free_allowance_used" | "subscription_needed" | "no_questions" | "no_mistakes" };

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
    if (!(from.is_free && FREE_QUESTIONS > 0) && !from.is_preview && !(await isSubscribed(params.userId, subject.level, params.now))) {
      return { ok: false, status: 403, error: "Subscribe to this level to continue", reason: "subscription_needed" };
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

  const subscribed = isPreview || (await isSubscribed(params.userId, subject.level, params.now));
  if (subscribed) {
    // A series left in the middle comes first: finish it, then ten new questions.
    const { data: open } = await db
      .from("academy_sessions")
      .select("id, question_ids")
      .eq("user_id", params.userId)
      .eq("subject_id", subject.id)
      .eq("mode", "practice")
      .eq("status", "active")
      .eq("is_free", false)
      .eq("is_preview", isPreview)
      .order("started_at", { ascending: false })
      .limit(1);
    if (open?.[0] && (await countUsable(open[0].question_ids as string[], isPreview)) > 0) {
      return { ok: true, sessionId: open[0].id };
    }
  }
  let freeUsed = 0;
  if (!subscribed && FREE_QUESTIONS > 0) {
    const { data: freeSessions, error } = await db
      .from("academy_sessions")
      .select("id, status, question_ids")
      .eq("user_id", params.userId)
      .eq("subject_id", subject.id)
      .eq("is_free", true)
      .eq("mode", "practice");
    // Never hand out a second free trial because the first could not be read.
    if (error) throw new Error(`read free sessions failed: ${error.message}`);
    // Left in the middle: take the student back to it.
    const open = freeSessions?.find((s) => s.status === "active");
    if (open) return { ok: true, sessionId: open.id };
    freeUsed = countFreeQuestionsUsed(freeSessions ?? []);
  }
  const access = decideSessionAccess({ subscribed, freeQuestionsUsedInSubject: freeUsed });
  if (!access.allowed) {
    const error =
      access.reason === "free_allowance_used"
        ? "You have used your free questions for this subject"
        : "Subscribe to this level to practise";
    return { ok: false, status: 403, error, reason: access.reason };
  }

  // Random, and an answered question only returns once the whole subject is done.
  const { data: picked, error: pickError } = await db.rpc("academy_pick_questions", {
    p_user: params.userId,
    p_subject: subject.id,
    p_size: access.sessionSize,
    p_include_drafts: isPreview,
  });
  if (pickError) throw new Error(`pick questions failed: ${pickError.message}`);
  const questionIds = picked as string[];
  if (questionIds.length === 0) return { ok: false, status: 409, error: "No questions yet for this subject", reason: "no_questions" };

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
  if (error?.code === "23505" && access.isFree) {
    // Two taps at once: the database keeps a single free trial. Open that one.
    const { data: first } = await db
      .from("academy_sessions")
      .select("id")
      .eq("user_id", params.userId)
      .eq("subject_id", subject.id)
      .eq("is_free", true)
      .eq("mode", "practice")
      .eq("is_preview", false)
      .single();
    if (first) return { ok: true, sessionId: first.id };
  }
  if (error || !created) throw new Error(`create session failed: ${error?.message}`);
  return { ok: true, sessionId: created.id };
}

export interface SessionView {
  id: string;
  subjectId: string;
  subjectName: string;
  level: GceLevel;
  /** Paid quiz whose subscription has ended: nothing may be shown. */
  locked: boolean;
  mode: string;
  status: string;
  isPreview: boolean;
  questions: StudentQuestion[];
  /** Feedback for questions already answered (to resume after a reload). */
  answered: Record<string, AnswerFeedback & { selectedOptionId: string | null; numericAnswer: number | null }>;
  result: (SessionResult & { streak: number; newStreakDay: boolean; progress: SeriesProgress | null }) | null;
}

/** Everything the session page needs. Correct answers only for questions already answered. */
export async function getSessionView(userId: string, sessionId: string, now: Date): Promise<SessionView | null> {
  const db = supabaseAdmin();
  const { data: session } = await db
    .from("academy_sessions")
    .select("id, user_id, subject_id, mode, status, question_ids, is_free, is_preview, started_at, xp_earned, academy_subjects(name, level)")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session || session.user_id !== userId) return null;

  const subjectRel = session.academy_subjects as unknown as { name: string; level: GceLevel };
  const base = {
    id: session.id,
    subjectId: session.subject_id,
    subjectName: subjectRel.name,
    level: subjectRel.level,
    mode: session.mode,
    status: session.status,
    isPreview: session.is_preview,
  };
  if (
    !mayContinueSession(session, false, now) &&
    !(await isSubscribed(userId, subjectRel.level, now))
  ) {
    return { ...base, locked: true, questions: [], answered: {}, result: null };
  }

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
    result = { ...r, xp: session.xp_earned, streak: streak ? displayedStreak(streak, now) : 0, newStreakDay: false, progress: await seriesProgress(userId, session.subject_id, session.mode, (attempts ?? []).length) };
  }

  return {
    ...base,
    locked: false,
    questions: visible.map((q) => toStudentQuestion(q)),
    answered,
    result,
  };
}

export type CompleteResult =
  | { ok: true; result: SessionResult & { streak: number; newStreakDay: boolean; longestStreak: number; progress: SeriesProgress | null } }
  | { ok: false; status: 403 | 404 | 409; error: string };

/**
 * Finishes a session once every question is answered: score, XP and the
 * daily streak (Douala day) are computed on the server. Idempotent.
 */
export async function completeSession(userId: string, sessionId: string, now: Date): Promise<CompleteResult> {
  const db = supabaseAdmin();
  const { data: session } = await db
    .from("academy_sessions")
    .select("id, user_id, subject_id, mode, status, question_ids, is_free, is_preview, started_at, academy_subjects(level)")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session || session.user_id !== userId) return { ok: false, status: 404, error: "Session not found" };

  const { level } = session.academy_subjects as unknown as { level: GceLevel };
  if (!mayContinueSession(session, false, now) && !(await isSubscribed(userId, level, now))) {
    return { ok: false, status: 403, error: "Subscribe to this level to continue" };
  }

  const { data: attempts, error: attemptsError } = await db
    .from("academy_attempts")
    .select("question_id, is_correct, self_checked")
    .eq("session_id", session.id);
  if (attemptsError) throw new Error(`read answers failed: ${attemptsError.message}`);
  const result = computeSessionResult(attempts);
  const progress = () => seriesProgress(userId, session.subject_id, session.mode, attempts.length);

  const { data: streakRow } = await db
    .from("academy_streaks")
    .select("current_streak, longest_streak, last_active_date, xp_total")
    .eq("user_id", userId)
    .maybeSingle();

  if (session.status === "completed") {
    const s = streakRow ?? { current_streak: 0, longest_streak: 0, last_active_date: null };
    return { ok: true, result: { ...result, streak: displayedStreak(s, now), newStreakDay: false, longestStreak: s.longest_streak, progress: await progress() } };
  }
  // A question withdrawn meanwhile cannot be answered: it must not block the end.
  const answeredIds = new Set(attempts.map((a) => a.question_id as string));
  const missing = (session.question_ids as string[]).filter((id) => !answeredIds.has(id));
  if (missing.length > 0 && (await countUsable(missing, session.is_preview)) > 0) {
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
    return { ok: true, result: { ...result, streak: displayedStreak(state, now), newStreakDay: false, longestStreak: state.longest_streak, progress: await progress() } };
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
    result: { ...result, streak: update.current_streak, newStreakDay: update.newStreakDay, longestStreak: update.longest_streak, progress: await progress() },
  };
}

