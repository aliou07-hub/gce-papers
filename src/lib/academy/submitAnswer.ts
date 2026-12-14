import { checkAnswer, type GradableQuestion, type Submission } from "./answerCheck";
import { ACADEMY_CONFIG } from "./config";

/**
 * Everything submitAnswer needs from storage. The production implementation
 * is in repo.ts (Supabase, service role); tests use an in-memory fake.
 */
export interface AnswerRepo {
  getSession(sessionId: string): Promise<{
    id: string;
    user_id: string;
    subject_id: string;
    status: string;
    question_ids: string[];
  } | null>;
  getApprovedQuestion(questionId: string): Promise<
    | (GradableQuestion & {
        explanation: string | null;
        numeric_unit: string | null;
      })
    | null
  >;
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
    is_correct: boolean;
  }): Promise<"ok" | "duplicate">;
}

export type SubmitResult =
  | {
      status: 200;
      body: {
        correct: boolean;
        explanation: string | null;
        /** Only revealed after the answer is locked in. */
        correctOptionId: string | null;
        correctValue: number | null;
        unit: string | null;
      };
    }
  | { status: 400 | 404 | 409 | 429; body: { error: string } };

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

  const since = new Date(input.now.getTime() - ACADEMY_CONFIG.answerRateLimit.windowMs);
  if ((await repo.countAttemptsSince(input.userId, since)) >= ACADEMY_CONFIG.answerRateLimit.perMinute) {
    return { status: 429, body: { error: "Slow down a little, then continue." } };
  }

  if (await repo.hasAttempt(session.id, input.questionId)) {
    return { status: 409, body: { error: "You already answered this question" } };
  }

  const question = await repo.getApprovedQuestion(input.questionId);
  if (!question) return { status: 404, body: { error: "Question not found" } };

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

  const inserted = await repo.insertAttempt({
    session_id: session.id,
    user_id: input.userId,
    question_id: question.id,
    subject_id: session.subject_id,
    selected_option_id: result.optionId ?? null,
    numeric_answer: result.numericValue ?? null,
    is_correct: result.correct,
  });
  // Two taps at once: the database's unique (session, question) wins.
  if (inserted === "duplicate") {
    return { status: 409, body: { error: "You already answered this question" } };
  }

  return {
    status: 200,
    body: {
      correct: result.correct,
      explanation: question.explanation,
      correctOptionId: question.options.find((o) => o.is_correct)?.id ?? null,
      correctValue: question.type === "numeric_input" ? Number(question.correct_numeric) : null,
      unit: question.numeric_unit,
    },
  };
}
