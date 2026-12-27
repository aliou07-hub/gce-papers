import type { GceLevel } from "./types";

/*
 * Prices proposed in the admin upload form for a single document. Students no
 * longer buy documents one by one: the price they pay is in yearPack.ts.
 */

/** O-Level is flat per paper regardless of subject or paper number. */
const O_LEVEL_QUESTIONS_PRICE = 150;
const O_LEVEL_SCHEME_PRICE = 200;

/** A-Level: Paper 1 costs more than the other papers; marking schemes are
 * a flat price regardless of paper number. */
const A_LEVEL_PAPER_ONE_QUESTIONS_PRICE = 250;
const A_LEVEL_OTHER_PAPER_QUESTIONS_PRICE = 200;
const A_LEVEL_SCHEME_PRICE = 200;

function paperNumber(paper: string | null): number | null {
  const match = paper?.match(/paper\s+(\d+)/i);
  return match ? Number(match[1]) : null;
}

/** `paper` is the raw label e.g. "Paper 1 (MCQ)", as split off the subject
 * by splitPaperLabel — pass null for a subject with a single, unlabeled paper. */
export function questionsOnlyPrice(level: GceLevel, paper: string | null = null): number {
  if (level === "O_LEVEL") return O_LEVEL_QUESTIONS_PRICE;
  return paperNumber(paper) === 1
    ? A_LEVEL_PAPER_ONE_QUESTIONS_PRICE
    : A_LEVEL_OTHER_PAPER_QUESTIONS_PRICE;
}

export function schemeOnlyPrice(level: GceLevel): number {
  return level === "O_LEVEL" ? O_LEVEL_SCHEME_PRICE : A_LEVEL_SCHEME_PRICE;
}

