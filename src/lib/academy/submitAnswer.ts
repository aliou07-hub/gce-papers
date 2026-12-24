import { checkAnswer, type GradableQuestion, type Submission } from "./answerCheck";
import type { GceLevel } from "@/lib/types";
import { mayContinueSession } from "./access";
import { ACADEMY_CONFIG } from "./config";

export interface SessionRow {
  id: string;
  user_id: string;
  subject_id: string;
  status: string;
  question_ids: string[];
  /** Admin preview: may contain draft questions of an unpublished subject. */
  is_preview: boolean;
  is_free: boolean;
  started_at: string;
  /** Level of the session's subject. */
  level: GceLevel;
}

export type QuestionWithAnswer = GradableQuestion & {
  explanation: string | null;
  numeric_unit: string | null;
  official_solution: string | null;
};

/**
 * Everything submitAnswer needs from storage. The production implementation
 * is in repo.ts (Supabase, service role); tests use an in-memory fake.
 */
export interface AnswerRepo {
  getSession(sessionId: string): Promise<SessionRow | null>;
  isSubscribed(userId: string, level: GceLevel, now: Date): Promise<boolean>;
  /** Approved questions only, unless includeDrafts (admin preview sessions). */
  getQuestion(questionId: string, opts: { includeDrafts: boolean }): Promise<QuestionWithAnswer | null>;
  hasAttempt(sessionId: string, questionId: string): Promise<boolean>;
  countAttemptsSince(userId: string, since: Date): Promise<number>;
  /** Returns "duplicate" if (session, question) already has an attempt. */
  insertAttempt(row: {
    session_id: string;
    user_id: string;
    question_id: string;
    subject_id: string;
    selected_option_id: string | null;
    numeric_answer: number | null;
    is_correct: boolean | null;
    self_checked: boolean;
  }): Promise<"ok" | "duplicate">;
}

export interface AnswerFeedback {
  /** null for a self-checked (written) question. */
  correct: boolean | null;
  explanation: string | null;
  /** Only revealed after the answer is locked in. */
  correctOptionId: string | null;
  correctValue: number | null;
  unit: string | null;
  officialSolution: string | null;
}

export type SubmitResult =
  | { status: 200; body: AnswerFeedback }
  | { status: 400 | 403 | 404 | 409 | 429; body: { error: string } };

export async function submitAnswer(
  repo: AnswerRepo,
  input: { userId: string; sessionId: string; questionId: string; submission: Submission; now: Date }
): Promise<SubmitResult> {
  const session = await repo.getSession(input.sessionId);
  // Someone else's session looks exactly like a missing one.
  if (!session || session.user_id !== input.userId) {
    return { status: 404, body: { error: "Session not found" } };
  }
  if (session.status !== "active") {
    return { status: 409, body: { error: "This session is finished" } };
  }
  if (!session.question_ids.includes(input.questionId)) {
    return { status: 400, body: { error: "This question is not part of the session" } };
  }
  if (
    !mayContinueSession(session, false, input.now) &&
    !(await repo.isSubscribed(input.userId, session.level, input.now))
  ) {
    return { status: 403, body: { error: "Your subscription to this level has ended" } };
  }

  const since = new Date(input.now.getTime() - ACADEMY_CONFIG.answerRateLimit.windowMs);
  if ((await repo.countAttemptsSince(input.userId, since)) >= ACADEMY_CONFIG.answerRateLimit.perMinute) {
    return { status: 429, body: { error: "Slow down a little, then continue." } };
  }

  if (await repo.hasAttempt(session.id, input.questionId)) {
    return { status: 409, body: { error: "You already answered this question" } };
  }

  const question = await repo.getQuestion(input.questionId, { includeDrafts: session.is_preview });
  if (!question) return { status: 404, body: { error: "Question not found" } };

  let attempt: { selected_option_id: string | null; numeric_answer: number | null; is_correct: boolean | null; self_checked: boolean };

  if (question.type === "written") {
    // Long answers: show the official solution for self-checking, never graded.
    if (input.submission.kind !== "self_check") {
      return { status: 400, body: { error: "This answer doesn't match the question type" } };
    }
    attempt = { selected_option_id: null, numeric_answer: null, is_correct: null, self_checked: true };
  } else {
    const result = checkAnswer(question, input.submission);
    if (!result.ok) {
      const messages = {
        wrong_submission_type: "This answer doesn't match the question type",
        unknown_option: "Unknown option",
        not_a_number: "Type a number, e.g. 12.5",
        not_gradable: "This question is not graded",
      } as const;
      return { status: 400, body: { error: messages[result.error] } };
    }
    attempt = {
      selected_option_id: result.optionId ?? null,
      numeric_answer: result.numericValue ?? null,
      is_correct: result.correct,
      self_checked: false,
    };
  }

  const inserted = await repo.insertAttempt({
    session_id: session.id,
    user_id: input.userId,
    question_id: question.id,
    subject_id: session.subject_id,
    ...attempt,
  });
  // Two taps at once: the database's unique (session, question) wins.
  if (inserted === "duplicate") {
    return { status: 409, body: { error: "You already answered this question" } };
  }

  return { status: 200, body: feedbackFor(question, attempt.is_correct) };
}

/** What the student sees after answering (also used to rebuild a resumed session). */
export function feedbackFor(question: QuestionWithAnswer, correct: boolean | null): AnswerFeedback {
  return {
    correct,
    explanation: question.explanation,
    correctOptionId: question.options.find((o) => o.is_correct)?.id ?? null,
    correctValue: question.type === "numeric_input" ? Number(question.correct_numeric) : null,
    unit: question.numeric_unit,
    officialSolution: question.type === "written" ? question.official_solution : null,
  };
}
