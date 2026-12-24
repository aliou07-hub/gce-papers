import { describe, expect, it } from "vitest";
import {
  creditApplied,
  currentSubscriptionEnd,
  decideSessionAccess,
  examEnd,
  hasActiveSubscription,
  isPlanAvailable,
  isSubscriptionActive,
  mayContinueSession,
  paidPeriod,
  subscriptionPeriod,
} from "../access";
import { ACADEMY_CONFIG } from "../config";

const now = new Date("2026-12-14T12:00:00Z");

describe("isSubscriptionActive", () => {
  const base = { level: "O_LEVEL" as const, starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-01-01T00:00:00Z" };
  it("confirmed and in period: active", () => {
    expect(isSubscriptionActive({ ...base, payment_status: "confirmed" }, now)).toBe(true);
  });
  it("pending or failed payment never grants access", () => {
    expect(isSubscriptionActive({ ...base, payment_status: "pending" }, now)).toBe(false);
    expect(isSubscriptionActive({ ...base, payment_status: "failed" }, now)).toBe(false);
  });
  it("expired: back to free", () => {
    expect(isSubscriptionActive({ ...base, payment_status: "confirmed" }, new Date("2027-01-01T00:00:00Z"))).toBe(false);
  });
  it("any one active subscription is enough", () => {
    expect(
      hasActiveSubscription(
        [
          { level: "O_LEVEL", payment_status: "failed", starts_at: null, ends_at: null },
          { ...base, payment_status: "confirmed" },
        ],
        "O_LEVEL",
        now
      )
    ).toBe(true);
  });
  it("a subscription never opens the other level", () => {
    for (const [paid, other] of [["O_LEVEL", "A_LEVEL"], ["A_LEVEL", "O_LEVEL"]] as const) {
      const subs = [{ ...base, level: paid, payment_status: "confirmed" as const }];
      expect(hasActiveSubscription(subs, paid, now)).toBe(true);
      expect(hasActiveSubscription(subs, other, now)).toBe(false);
      expect(currentSubscriptionEnd(subs, other, now)).toBeNull();
    }
  });
  it("a paid quiz cannot be kept for after the subscription", () => {
    const s = { is_free: false, is_preview: false, started_at: "2026-12-14T11:30:00Z" };
    expect(mayContinueSession(s, false, now)).toBe(true); // begun 30 minutes ago
    expect(mayContinueSession({ ...s, started_at: "2026-12-14T10:30:00Z" }, false, now)).toBe(false);
    expect(mayContinueSession({ ...s, started_at: "2026-12-01T10:30:00Z" }, true, now)).toBe(true);
    // A free quiz already started may be finished later.
    expect(mayContinueSession({ ...s, is_free: true, started_at: "2026-12-01T10:30:00Z" }, false, now)).toBe(true);
  });
  it("prices per level", () => {
    const { month1, month3, untilExam } = ACADEMY_CONFIG.plans;
    expect([month1, month3, untilExam].map((p) => p.priceFcfa.O_LEVEL)).toEqual([1500, 4000, 7000]);
    expect([month1, month3, untilExam].map((p) => p.priceFcfa.A_LEVEL)).toEqual([2000, 5000, 9000]);
  });
});

describe("decideSessionAccess", () => {
  it("subscriber always gets a full series", () => {
    for (const free of [{ given: true, left: 5 }, { given: true, left: 0 }, { given: false, left: 0 }]) {
      expect(decideSessionAccess({ subscribed: true, free })).toEqual({ allowed: true, sessionSize: 10, isFree: false });
    }
  });
  it("new account: 5 free quizzes of 5 questions", () => {
    expect(ACADEMY_CONFIG.free).toEqual({ quizzes: 5, questionsPerQuiz: 5 });
    for (const left of [5, 1]) {
      expect(decideSessionAccess({ subscribed: false, free: { given: true, left } })).toEqual({ allowed: true, sessionSize: 5, isFree: true });
    }
  });
  it("free quizzes used or never given: nothing without a subscription", () => {
    const refused = { allowed: false, sessionSize: 0, isFree: false };
    expect(decideSessionAccess({ subscribed: false, free: { given: true, left: 0 } })).toEqual({ ...refused, reason: "free_allowance_used" });
    expect(decideSessionAccess({ subscribed: false, free: { given: false, left: 5 } })).toEqual({ ...refused, reason: "subscription_needed" });
  });
});

describe("subscriptionPeriod", () => {
  it("1 month from confirmation", () => {
    const { startsAt, endsAt } = subscriptionPeriod("month1", new Date("2026-12-14T12:00:00Z"), null);
    expect(startsAt.toISOString()).toBe("2026-12-14T12:00:00.000Z");
    expect(endsAt.toISOString()).toBe("2027-01-14T22:59:59.000Z");
  });
  it("renewing early stacks after the current end", () => {
    const { startsAt, endsAt } = subscriptionPeriod("month3", now, new Date("2027-01-10T00:00:00Z"));
    expect(startsAt.toISOString()).toBe("2027-01-10T00:00:00.000Z");
    expect(endsAt.toISOString()).toBe("2027-04-10T22:59:59.000Z");
  });
  it("until the exam ends on the exam end date, Douala time", () => {
    const { endsAt } = subscriptionPeriod("untilExam", now, null);
    expect(endsAt.toISOString()).toBe(new Date(`${ACADEMY_CONFIG.examEndDate}T23:59:59+01:00`).toISOString());
  });
});

describe("buying and delivering plans", () => {
  const sub = (status: "pending" | "confirmed" | "failed", ends_at: string) => ({
    level: "A_LEVEL" as const,
    payment_status: status,
    starts_at: "2026-12-01T00:00:00Z",
    ends_at,
  });
  it("current end: latest paid period, ignoring unpaid and expired ones", () => {
    const end = currentSubscriptionEnd(
      [
        sub("confirmed", "2027-01-01T00:00:00Z"),
        sub("confirmed", "2027-04-01T00:00:00Z"),
        sub("failed", "2027-09-01T00:00:00Z"),
      ],
      "A_LEVEL",
      now
    );
    expect(end?.toISOString()).toBe("2027-04-01T00:00:00.000Z");
    expect(currentSubscriptionEnd([sub("confirmed", "2026-12-02T00:00:00Z")], "A_LEVEL", now)).toBeNull();
  });
  it("until the exam is not sold twice, nor after the exam", () => {
    expect(isPlanAvailable("untilExam", now, null)).toBe(true);
    expect(isPlanAvailable("untilExam", now, examEnd())).toBe(false);
    expect(isPlanAvailable("untilExam", new Date("2027-07-02T00:00:00Z"), null)).toBe(false);
    expect(isPlanAvailable("month1", now, examEnd())).toBe(true);
  });
  it("invitation credit pays at most half", () => {
    expect(creditApplied(2000, 0)).toBe(0);
    expect(creditApplied(2000, 300)).toBe(300);
    expect(creditApplied(1500, 5000)).toBe(750);
    expect(creditApplied(1500, -10)).toBe(0);
  });
  it("money received always buys a non-empty period", () => {
    for (const currentEnd of [null, examEnd()]) {
      const { startsAt, endsAt } = paidPeriod("untilExam", now, currentEnd);
      expect(endsAt.getTime()).toBeGreaterThan(startsAt.getTime());
    }
    const late = paidPeriod("untilExam", new Date("2027-07-02T00:00:00Z"), null);
    expect(late.endsAt.toISOString()).toBe("2027-08-02T22:59:59.000Z");
  });
});
