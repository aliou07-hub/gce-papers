import { beforeEach, describe, expect, it } from "vitest";
import { checkAnswer, parseStudentNumber } from "../answerCheck";
import { submitAnswer, type AnswerRepo } from "../submitAnswer";
import { toStudentQuestion } from "../studentQuestion";
import { ACADEMY_CONFIG } from "../config";

const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const S = "33333333-3333-4333-8333-333333333333";
const Q_MCQ = "44444444-4444-4444-8444-444444444444";
const Q_NUM = "55555555-5555-4555-8555-555555555555";
const Q_DRAFT = "66666666-6666-4666-8666-666666666666";
const Q_WRITTEN = "88888888-8888-4888-8888-888888888888";
const OPT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OPT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const now = new Date("2026-12-14T12:00:00Z");

describe("parseStudentNumber", () => {
  it.each([
    ["3.5", 3.5],
    ["3,5", 3.5],
    [" -2 ", -2],
    ["1 000", 1000],
    ["2.5e3", 2500],
    [".5", 0.5],
  ])("%s -> %s", (raw, value) => expect(parseStudentNumber(raw)).toBe(value));
  it.each(["", "abc", "3.5.1", "1/2", "12kg", "--1"])("rejects %s", (raw) =>
    expect(parseStudentNumber(raw)).toBeNull()
  );
});

describe("checkAnswer", () => {
  const mcq = {
    id: Q_MCQ,
    type: "mcq_single" as const,
    correct_numeric: null,
    numeric_tolerance: null,
    options: [
      { id: OPT_A, is_correct: false },
      { id: OPT_B, is_correct: true },
    ],
  };
  const num = { id: Q_NUM, type: "numeric_input" as const, correct_numeric: "9.81", numeric_tolerance: "0.01", options: [] };

  it("right option is correct, wrong option is not", () => {
    expect(checkAnswer(mcq, { kind: "option", optionId: OPT_B })).toMatchObject({ ok: true, correct: true });
    expect(checkAnswer(mcq, { kind: "option", optionId: OPT_A })).toMatchObject({ ok: true, correct: false });
  });
  it("an option from another question is rejected", () => {
    expect(checkAnswer(mcq, { kind: "option", optionId: "ffffffff-ffff-4fff-8fff-ffffffffffff" })).toMatchObject({ ok: false });
  });
  it("numeric within tolerance (with a comma) is correct", () => {
    expect(checkAnswer(num, { kind: "numeric", value: "9,8" })).toMatchObject({ ok: true, correct: true });
    expect(checkAnswer(num, { kind: "numeric", value: "9.83" })).toMatchObject({ ok: true, correct: false });
  });
  it("float noise never fails an exact answer", () => {
    const q = { ...num, correct_numeric: 0.3, numeric_tolerance: 0 };
    expect(checkAnswer(q, { kind: "numeric", value: String(0.1 + 0.2) })).toMatchObject({ correct: true });
  });
  it("written questions are never graded", () => {
    expect(checkAnswer({ ...num, type: "written" }, { kind: "self_check" })).toMatchObject({ ok: false, error: "not_gradable" });
  });
});

describe("toStudentQuestion never leaks the answer", () => {
  it("drops is_correct, correct value, explanation and solution", () => {
    const row = {
      id: Q_MCQ,
      type: "mcq_single" as const,
      text: "Which organelle makes ATP?",
      numeric_unit: null,
      correct_numeric: 42,
      explanation: "SECRET EXPLANATION",
      official_solution: "SECRET SOLUTION",
      options: [
        { id: OPT_B, label: "B", text: "Mitochondrion", is_correct: true, sort_order: 2 },
        { id: OPT_A, label: "A", text: "Ribosome", is_correct: false, sort_order: 1 },
      ],
    };
    const out = toStudentQuestion(row);
    const json = JSON.stringify(out);
    expect(json).not.toMatch(/is_correct|SECRET|correct_numeric|42/);
    expect(out.options.map((o) => o.label)).toEqual(["A", "B"]);
  });
});

/** In-memory AnswerRepo that mimics the database's unique (session, question). */
function fakeRepo() {
  const attempts: { session_id: string; question_id: string; user_id: string; at: Date }[] = [];
  const sessions = new Map([
    [S, { id: S, user_id: U, subject_id: "subj", status: "active", question_ids: [Q_MCQ, Q_NUM, Q_DRAFT, Q_WRITTEN], is_preview: false, is_free: false, started_at: "2026-12-14T11:55:00Z", level: "O_LEVEL" as const }],
  ]);
  const questions = new Map([
    [
      Q_MCQ,
      {
        id: Q_MCQ,
        type: "mcq_single" as const,
        correct_numeric: null,
        numeric_tolerance: null,
        numeric_unit: null,
        official_solution: null,
        explanation: "Mitochondria make ATP.",
        options: [
          { id: OPT_A, is_correct: false },
          { id: OPT_B, is_correct: true },
        ],
      },
    ],
    [
      Q_NUM,
      { id: Q_NUM, type: "numeric_input" as const, correct_numeric: 9.81, numeric_tolerance: 0.01, numeric_unit: "m/s²", official_solution: null, explanation: "g", options: [] },
    ],
    [
      Q_WRITTEN,
      { id: Q_WRITTEN, type: "written" as const, correct_numeric: null, numeric_tolerance: null, numeric_unit: null, official_solution: "Villi increase surface area.", explanation: null, options: [] },
    ],
  ]);
  const drafts = new Map([
    [Q_DRAFT, { id: Q_DRAFT, type: "true_false" as const, correct_numeric: null, numeric_tolerance: null, numeric_unit: null, official_solution: null, explanation: "draft", options: [{ id: OPT_A, is_correct: true }] }],
  ]);
  const subscribed = new Set<string>();
  const repo: AnswerRepo = {
    async isSubscribed(_user, level) {
      return subscribed.has(level);
    },
    async getSession(id) {
      return sessions.get(id) ?? null;
    },
    // Q_DRAFT is not approved: only an admin preview session can see it.
    async getQuestion(id, { includeDrafts }) {
      return questions.get(id) ?? (includeDrafts ? drafts.get(id) ?? null : null);
    },
    async hasAttempt(s, q) {
      return attempts.some((a) => a.session_id === s && a.question_id === q);
    },
    async countAttemptsSince(u, since) {
      return attempts.filter((a) => a.user_id === u && a.at >= since).length;
    },
    async insertAttempt(row) {
      if (attempts.some((a) => a.session_id === row.session_id && a.question_id === row.question_id)) return "duplicate";
      attempts.push({ ...row, at: now });
      return "ok";
    },
  };
  return { repo, sessions, attempts, subscribed };
}

describe("submitAnswer (server-side checking)", () => {
  let f: ReturnType<typeof fakeRepo>;
  beforeEach(() => {
    f = fakeRepo();
  });
  const send = (over: Partial<Parameters<typeof submitAnswer>[1]> = {}) =>
    submitAnswer(f.repo, {
      userId: U,
      sessionId: S,
      questionId: Q_MCQ,
      submission: { kind: "option", optionId: OPT_B },
      now,
      ...over,
    });

  it("grades a correct answer and only then reveals the explanation", async () => {
    const r = await send();
    expect(r).toEqual({
      status: 200,
      body: { correct: true, explanation: "Mitochondria make ATP.", correctOptionId: OPT_B, correctValue: null, unit: null, officialSolution: null },
    });
  });

  it("grades a wrong answer as not correct", async () => {
    const r = await send({ submission: { kind: "option", optionId: OPT_A } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ correct: false, correctOptionId: OPT_B });
  });

  it("locks the question after the first answer in the session", async () => {
    await send({ submission: { kind: "option", optionId: OPT_A } });
    const second = await send({ submission: { kind: "option", optionId: OPT_B } });
    expect(second.status).toBe(409);
    expect(f.attempts).toHaveLength(1);
  });

  it("two simultaneous taps record only one attempt", async () => {
    const [a, b] = await Promise.all([send(), send()]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(f.attempts).toHaveLength(1);
  });

  it("another student's session is invisible (404)", async () => {
    expect((await send({ userId: OTHER })).status).toBe(404);
  });

  it("a question outside the session is refused", async () => {
    expect((await send({ questionId: "77777777-7777-4777-8777-777777777777" })).status).toBe(400);
  });

  it("an unapproved question is never graded", async () => {
    expect((await send({ questionId: Q_DRAFT })).status).toBe(404);
  });

  it("a finished session accepts no answers", async () => {
    f.sessions.get(S)!.status = "completed";
    expect((await send()).status).toBe(409);
  });

  it("numeric answers are checked with tolerance and unit returned", async () => {
    const r = await send({ questionId: Q_NUM, submission: { kind: "numeric", value: "9,81" } });
    expect(r.body).toMatchObject({ correct: true, correctValue: 9.81, unit: "m/s²" });
  });

  it("old paid quiz: only a subscription to its own level lets the student answer", async () => {
    f.sessions.get(S)!.started_at = "2026-12-10T12:00:00Z";
    const answer = { questionId: Q_MCQ, submission: { kind: "option" as const, optionId: OPT_A } };
    expect((await send(answer)).status).toBe(403);
    f.subscribed.add("A_LEVEL");
    expect((await send(answer)).status).toBe(403);
    f.subscribed.add("O_LEVEL");
    expect((await send(answer)).status).toBe(200);
  });

  it("an admin preview session can practise draft questions", async () => {
    f.sessions.get(S)!.is_preview = true;
    const r = await send({ questionId: Q_DRAFT, submission: { kind: "option", optionId: OPT_A } });
    expect(r.body).toMatchObject({ correct: true });
  });

  it("written question: self-check reveals the solution, is not graded, and is locked", async () => {
    const r = await send({ questionId: Q_WRITTEN, submission: { kind: "self_check" } });
    expect(r).toMatchObject({ status: 200, body: { correct: null, officialSolution: "Villi increase surface area." } });
    expect((await send({ questionId: Q_WRITTEN, submission: { kind: "self_check" } })).status).toBe(409);
  });

  it("written question cannot be \"answered\" with an option", async () => {
    expect((await send({ questionId: Q_WRITTEN, submission: { kind: "option", optionId: OPT_A } })).status).toBe(400);
  });

  it("self_check is refused on a graded question (no free peek at the answer)", async () => {
    expect((await send({ submission: { kind: "self_check" } })).status).toBe(400);
    expect(f.attempts).toHaveLength(0);
  });

  it("rate limit: too many answers in a minute are refused", async () => {
    for (let i = 0; i < ACADEMY_CONFIG.answerRateLimit.perMinute; i++) {
      f.attempts.push({ session_id: "x" + i, question_id: "q", user_id: U, at: now });
    }
    expect((await send()).status).toBe(429);
  });
});
