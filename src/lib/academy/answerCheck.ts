/**
 * Pure answer-checking logic. Runs on the server only (it needs the correct
 * answer, which never leaves the server before the student has answered).
 */

export type QuestionType = "mcq_single" | "true_false" | "numeric_input" | "written";

export interface GradableQuestion {
  id: string;
  type: QuestionType;
  correct_numeric: number | string | null;
  numeric_tolerance: number | string | null;
  options: { id: string; is_correct: boolean }[];
}

export type Submission =
  | { kind: "option"; optionId: string }
  | { kind: "numeric"; value: string }
  | { kind: "self_check" };

export type CheckResult =
  | { ok: true; correct: boolean; numericValue?: number; optionId?: string }
  | { ok: false; error: "wrong_submission_type" | "unknown_option" | "not_a_number" | "not_gradable" };

/**
 * Parses a student's typed number. Accepts "3.5", "3,5", " -2 ", "1 000",
 * "2.5e3". Rejects anything that isn't a single finite number.
 */
export function parseStudentNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function checkAnswer(question: GradableQuestion, submission: Submission): CheckResult {
  switch (question.type) {
    case "mcq_single":
    case "true_false": {
      if (submission.kind !== "option") return { ok: false, error: "wrong_submission_type" };
      const option = question.options.find((o) => o.id === submission.optionId);
      if (!option) return { ok: false, error: "unknown_option" };
      return { ok: true, correct: option.is_correct, optionId: option.id };
    }
    case "numeric_input": {
      if (submission.kind !== "numeric") return { ok: false, error: "wrong_submission_type" };
      const value = parseStudentNumber(submission.value);
      if (value === null) return { ok: false, error: "not_a_number" };
      const target = Number(question.correct_numeric);
      if (question.correct_numeric === null || !Number.isFinite(target)) {
        return { ok: false, error: "not_gradable" };
      }
      const tolerance = Math.abs(Number(question.numeric_tolerance ?? 0)) || 0;
      // Tiny epsilon so 0.1 + 0.2 style float noise never marks a right answer wrong.
      const correct = Math.abs(value - target) <= tolerance + 1e-9 * Math.max(1, Math.abs(target));
      return { ok: true, correct, numericValue: value };
    }
    case "written":
      // Long answers are self-checked against the official solution, never graded.
      return { ok: false, error: "not_gradable" };
  }
}
