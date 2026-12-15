import { ACADEMY_CONFIG } from "./config";

/** Fisher–Yates shuffle with an injectable random source (tests pass a seeded one). */
export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Chooses the questions for a new session: questions the student has not
 * yet answered correctly come first (random order), then already-mastered
 * ones to fill the session if the pool is small.
 */
export function pickQuestions(
  poolIds: string[],
  masteredIds: Set<string>,
  count: number,
  rng: () => number = Math.random
): string[] {
  const unique = [...new Set(poolIds)];
  const fresh = shuffle(unique.filter((id) => !masteredIds.has(id)), rng);
  const mastered = shuffle(unique.filter((id) => masteredIds.has(id)), rng);
  return [...fresh, ...mastered].slice(0, Math.max(0, count));
}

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
