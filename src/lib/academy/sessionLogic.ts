import { ACADEMY_CONFIG } from "./config";

/**
 * Free questions a student has already used in a subject: every distinct
 * question SERVED in a free session counts (not only answered ones), so
 * opening and abandoning sessions can't be used to read more questions.
 */
export function countFreeQuestionsUsed(freeSessions: { question_ids: string[] }[]): number {
  return new Set(freeSessions.flatMap((s) => s.question_ids)).size;
}

export interface SessionResult {
  graded: number;
  correct: number;
  selfChecked: number;
  xp: number;
  mistakes: string[];
}

/** Score and XP of a finished session. Self-checked (written) questions earn no score. */
export function computeSessionResult(
  attempts: { question_id: string; is_correct: boolean | null; self_checked: boolean }[]
): SessionResult {
  const graded = attempts.filter((a) => !a.self_checked);
  const correct = graded.filter((a) => a.is_correct === true).length;
  const { xpPerCorrect, xpSessionBonus } = ACADEMY_CONFIG.motivation;
  return {
    graded: graded.length,
    correct,
    selfChecked: attempts.length - graded.length,
    xp: correct * xpPerCorrect + (attempts.length > 0 ? xpSessionBonus : 0),
    mistakes: graded.filter((a) => a.is_correct === false).map((a) => a.question_id),
  };
}

/** Number of the 50-question result just completed by this series, or null. */
export function reachedReport(answeredBefore: number, answeredNow: number, every: number = ACADEMY_CONFIG.session.reportEvery): number | null {
  const block = Math.floor(answeredNow / every);
  return block > Math.floor(answeredBefore / every) ? block : null;
}
