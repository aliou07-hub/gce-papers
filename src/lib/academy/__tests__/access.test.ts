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
    // The free trial is switched off: an old free quiz is closed too.
    expect(mayContinueSession({ ...s, is_free: true }, false, now)).toBe(false);
  });
  it("prices per level", () => {
    const { month1, month3, untilExam } = ACADEMY_CONFIG.plans;
    expect([month1, month3, untilExam].map((p) => p.priceFcfa.O_LEVEL)).toEqual([1500, 4000, 7000]);
    expect([month1, month3, untilExam].map((p) => p.priceFcfa.A_LEVEL)).toEqual([2000, 5000, 9000]);
  });
});

describe("decideSessionAccess", () => {
  const free = 5;
  it("no free trial: nothing without a subscription", () => {
    expect(ACADEMY_CONFIG.free.questionsPerSubject).toBe(0);
    expect(decideSessionAccess({ subscribed: false, freeQuestionsUsedInSubject: 0 })).toMatchObject({
      allowed: false,
      sessionSize: 0,
      reason: "subscription_needed",
    });
  });
  it("subscriber always gets a full session", () => {
    expect(decideSessionAccess({ subscribed: true, freeQuestionsUsedInSubject: 999 })).toMatchObject({
      allowed: true,
      sessionSize: ACADEMY_CONFIG.session.size,
      isFree: false,
    });
  });
  it("new free user gets the free allowance", () => {
    expect(decideSessionAccess({ subscribed: false, freeQuestionsUsedInSubject: 0 }, free)).toMatchObject({
      allowed: true,
      sessionSize: Math.min(free, ACADEMY_CONFIG.session.freeSize),
      isFree: true,
    });
  });
  it("partly used allowance gives only what remains", () => {
    expect(decideSessionAccess({ subscribed: false, freeQuestionsUsedInSubject: free - 2 }, free).sessionSize).toBe(2);
  });
  it("used allowance: blocked with the upgrade reason", () => {
    expect(decideSessionAccess({ subscribed: false, freeQuestionsUsedInSubject: free }, free)).toMatchObject({
      allowed: false,
      reason: "free_allowance_used",
    });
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
