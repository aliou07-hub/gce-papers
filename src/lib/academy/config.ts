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
    /** After this many answers in a subject, the student sees a full result. */
    reportEvery: 50,
  },

  free: {
    /**
     * Free questions per subject, granted once per account. 0 = nothing
     * without a subscription. Put 5 to give a short trial again.
     */
    questionsPerSubject: 0,
  },

  /** One subscription opens ONE level. Prices per level, in FCFA. */
  plans: {
    month1: { label: "1 month", priceFcfa: { O_LEVEL: 1500, A_LEVEL: 2000 }, months: 1 },
    month3: { label: "3 months", priceFcfa: { O_LEVEL: 4000, A_LEVEL: 5000 }, months: 3 },
    untilExam: { label: "Until the exam", priceFcfa: { O_LEVEL: 7000, A_LEVEL: 9000 }, months: null },
  },
  /** End date of the "until the exam" plan (end of this day, Douala time). */
  examEndDate: "2027-06-30",
  /** A paid quiz already begun may be finished this long after it started, even if the plan ends meanwhile. */
  finishGraceMinutes: 60,

  referral: {
    /** Credit for the student whose friend pays a first subscription, in % of what the friend paid. */
    rewardPercent: 10,
    /** Credit can pay at most this share of a subscription. */
    maxCreditPercent: 50,
  },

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
