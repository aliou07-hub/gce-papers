import { describe, expect, it } from "vitest";
import { computeSessionResult, countFreeQuestionsUsed, pickQuestions, shuffle } from "../sessionLogic";
import { ACADEMY_CONFIG } from "../config";

/** Deterministic pseudo-random source for repeatable tests. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

describe("shuffle", () => {
  it("keeps every item exactly once", () => {
    const items = Array.from({ length: 20 }, (_, i) => `q${i}`);
    expect(shuffle(items, seeded(7)).sort()).toEqual([...items].sort());
  });
});

describe("pickQuestions", () => {
  const pool = ["a", "b", "c", "d", "e", "f"];
  it("returns at most the session size, no duplicates", () => {
    const picked = pickQuestions([...pool, "a", "b"], new Set(), 4, seeded(1));
    expect(picked).toHaveLength(4);
    expect(new Set(picked).size).toBe(4);
  });
  it("serves not-yet-mastered questions first", () => {
    const picked = pickQuestions(pool, new Set(["a", "b", "c", "d"]), 3, seeded(2));
    expect(picked.slice(0, 2).sort()).toEqual(["e", "f"]);
  });
  it("small pool: returns what exists", () => {
    expect(pickQuestions(["a"], new Set(), 10)).toEqual(["a"]);
    expect(pickQuestions([], new Set(), 10)).toEqual([]);
  });
});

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
