import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { AnswerRepo } from "./submitAnswer";

/** Supabase (service-role, server-only) implementation of AnswerRepo. */
export function supabaseAnswerRepo(): AnswerRepo {
  const db = supabaseAdmin();
  return {
    async getSession(sessionId) {
      const { data } = await db
        .from("academy_sessions")
        .select("id, user_id, subject_id, status, question_ids")
        .eq("id", sessionId)
        .maybeSingle();
      return data;
    },

    async getApprovedQuestion(questionId) {
      const { data } = await db
        .from("academy_questions")
        .select(
          "id, type, correct_numeric, numeric_tolerance, numeric_unit, explanation, options:academy_question_options(id, is_correct)"
        )
        .eq("id", questionId)
        .eq("review_status", "approved")
        .maybeSingle();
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
