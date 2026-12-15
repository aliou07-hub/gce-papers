import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { AnswerRepo } from "./submitAnswer";

export const QUESTION_WITH_ANSWER_COLUMNS =
  "id, type, text, correct_numeric, numeric_tolerance, numeric_unit, explanation, official_solution, review_status, options:academy_question_options(id, label, text, sort_order, is_correct)";

/** Supabase (service-role, server-only) implementation of AnswerRepo. */
export function supabaseAnswerRepo(): AnswerRepo {
  const db = supabaseAdmin();
  return {
    async getSession(sessionId) {
      const { data } = await db
        .from("academy_sessions")
        .select("id, user_id, subject_id, status, question_ids, is_preview")
        .eq("id", sessionId)
        .maybeSingle();
      return data;
    },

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
