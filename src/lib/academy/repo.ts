import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { GceLevel } from "@/lib/types";
import { hasActiveSubscription, type SubscriptionRow } from "./access";
import type { AnswerRepo } from "./submitAnswer";

export const QUESTION_WITH_ANSWER_COLUMNS =
  "id, type, text, correct_numeric, numeric_tolerance, numeric_unit, explanation, official_solution, review_status, options:academy_question_options(id, label, text, sort_order, is_correct)";

/** Whether the student has paid for this level, today. */
export async function isSubscribed(userId: string, level: GceLevel, now: Date): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("academy_subscriptions")
    .select("level, payment_status, starts_at, ends_at")
    .eq("user_id", userId)
    .eq("level", level)
    .eq("payment_status", "confirmed");
  // Never treat a paying student as a free one because of a database hiccup.
  if (error) throw new Error(`read subscriptions failed: ${error.message}`);
  return hasActiveSubscription((data ?? []) as SubscriptionRow[], level, now);
}

/** Supabase (service-role, server-only) implementation of AnswerRepo. */
export function supabaseAnswerRepo(): AnswerRepo {
  const db = supabaseAdmin();
  return {
    async getSession(sessionId) {
      const { data } = await db
        .from("academy_sessions")
        .select("id, user_id, subject_id, status, question_ids, is_preview, is_free, started_at, academy_subjects(level)")
        .eq("id", sessionId)
        .maybeSingle();
      if (!data) return null;
      const { academy_subjects, ...session } = data;
      return { ...session, level: (academy_subjects as unknown as { level: GceLevel }).level };
    },

    isSubscribed,

    async getQuestion(questionId, { includeDrafts }) {
      let query = db.from("academy_questions").select(QUESTION_WITH_ANSWER_COLUMNS).eq("id", questionId);
      query = includeDrafts
        ? query.in("review_status", ["approved", "draft", "needs_review"])
        : query.eq("review_status", "approved");
      const { data } = await query.maybeSingle();
      return data;
    },

    async hasAttempt(sessionId, questionId) {
      const { count } = await db
        .from("academy_attempts")
        .select("id", { count: "exact", head: true })
        .eq("session_id", sessionId)
        .eq("question_id", questionId);
      return (count ?? 0) > 0;
    },

    async countAttemptsSince(userId, since) {
      const { count } = await db
        .from("academy_attempts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("answered_at", since.toISOString());
      return count ?? 0;
    },

    async insertAttempt(row) {
      const { error } = await db.from("academy_attempts").insert(row);
      if (!error) return "ok";
      if (error.code === "23505") return "duplicate"; // unique (session_id, question_id)
      throw new Error(`insert attempt failed: ${error.message}`);
    },
  };
}
