/**
 * GCE Papers Academy — every tunable number lives here, and only here.
 * Document-shop prices are NOT here (see src/lib/pricing.ts and the
 * documents table): the two products are priced independently.
 */
export const ACADEMY_CONFIG = {
  /** Day boundaries for streaks and daily goals. */
  timeZone: "Africa/Douala",

  session: {
    /** Questions per session for a subscriber. */
    size: 10,
    /** Questions per session for a free user. */
    freeSize: 5,
  },

  free: {
    /** Free questions per subject, granted once per account. */
    questionsPerSubject: 5,
  },

  plans: {
    month1: { label: "1 month", priceFcfa: 2000, months: 1 },
    month3: { label: "3 months", priceFcfa: 5000, months: 3 },
    untilExam: { label: "Until the exam", priceFcfa: 12000, months: null },
  },
  /** End date of the "until the exam" plan (end of this day, Douala time). */
  examEndDate: "2027-06-30",

  motivation: {
    /** Sessions per day to meet the daily goal. */
    dailyGoalSessions: 1,
    maxHearts: 5,
    /** One heart comes back after this many minutes without practice. */
    heartRefillMinutes: 30,
    /** Hearts regained by a "practise your mistakes" session. */
    heartsFromReviewSession: 1,
    xpPerCorrect: 10,
    xpSessionBonus: 5,
  },

  /** Anti-abuse limits for the answer-check endpoint, per student. */
  answerRateLimit: {
    perMinute: 30,
    windowMs: 60_000,
  },

  mascots: {
    boy: "Ayuk",
    cat: "Mola",
  },
} as const;

export type AcademyPlanKey = keyof typeof ACADEMY_CONFIG.plans;
