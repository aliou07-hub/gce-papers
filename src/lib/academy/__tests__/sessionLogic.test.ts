import { describe, expect, it } from "vitest";
import { computeSessionResult, countFreeQuestionsUsed, reachedReport } from "../sessionLogic";
import { ACADEMY_CONFIG } from "../config";

describe("countFreeQuestionsUsed", () => {
  it("counts distinct questions served, even if never answered", () => {
    expect(countFreeQuestionsUsed([{ question_ids: ["a", "b", "c"] }, { question_ids: ["c", "d"] }])).toBe(4);
  });
});

describe("computeSessionResult", () => {
  const { xpPerCorrect, xpSessionBonus } = ACADEMY_CONFIG.motivation;
  it("scores graded answers, ignores self-checked ones, lists mistakes", () => {
    const r = computeSessionResult([
      { question_id: "a", is_correct: true, self_checked: false },
      { question_id: "b", is_correct: false, self_checked: false },
      { question_id: "c", is_correct: true, self_checked: false },
      { question_id: "d", is_correct: null, self_checked: true },
    ]);
    expect(r).toEqual({ graded: 3, correct: 2, selfChecked: 1, xp: 2 * xpPerCorrect + xpSessionBonus, mistakes: ["b"] });
  });
  it("no answers: no XP", () => {
    expect(computeSessionResult([]).xp).toBe(0);
  });
});

describe("reachedReport", () => {
  it("announces each block of 50 once, even with uneven series", () => {
    expect(reachedReport(30, 40, 50)).toBeNull();
    expect(reachedReport(40, 50, 50)).toBe(1);
    expect(reachedReport(50, 60, 50)).toBeNull();
    expect(reachedReport(47, 57, 50)).toBe(1);
    expect(reachedReport(97, 100, 50)).toBe(2);
  });
});
