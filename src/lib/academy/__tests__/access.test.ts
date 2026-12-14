import { describe, expect, it } from "vitest";
import { decideSessionAccess, hasActiveSubscription, isSubscriptionActive, subscriptionPeriod } from "../access";
import { ACADEMY_CONFIG } from "../config";

const now = new Date("2026-12-14T12:00:00Z");

describe("isSubscriptionActive", () => {
  const base = { starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-01-01T00:00:00Z" };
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
          { payment_status: "failed", starts_at: null, ends_at: null },
          { ...base, payment_status: "confirmed" },
        ],
        now
      )
    ).toBe(true);
  });
});

describe("decideSessionAccess", () => {
  const free = ACADEMY_CONFIG.free.questionsPerSubject;
  it("subscriber always gets a full session", () => {
    expect(decideSessionAccess({ subscribed: true, freeQuestionsUsedInSubject: 999 })).toMatchObject({
      allowed: true,
      sessionSize: ACADEMY_CONFIG.session.size,
      isFree: false,
    });
  });
  it("new free user gets the free allowance", () => {
    expect(decideSessionAccess({ subscribed: false, freeQuestionsUsedInSubject: 0 })).toMatchObject({
      allowed: true,
      sessionSize: Math.min(free, ACADEMY_CONFIG.session.freeSize),
      isFree: true,
    });
  });
  it("partly used allowance gives only what remains", () => {
    expect(decideSessionAccess({ subscribed: false, freeQuestionsUsedInSubject: free - 2 }).sessionSize).toBe(2);
  });
  it("used allowance: blocked with the upgrade reason", () => {
    expect(decideSessionAccess({ subscribed: false, freeQuestionsUsedInSubject: free })).toMatchObject({
      allowed: false,
      reason: "free_allowance_used",
    });
  });
});

describe("subscriptionPeriod", () => {
  it("1 month from confirmation", () => {
    const { startsAt, endsAt } = subscriptionPeriod("month1", new Date("2026-12-14T12:00:00Z"), null);
    expect(startsAt.toISOString()).toBe("2026-12-14T12:00:00.000Z");
    expect(endsAt.toISOString()).toBe("2027-01-14T12:00:00.000Z");
  });
  it("renewing early stacks after the current end", () => {
    const { startsAt, endsAt } = subscriptionPeriod("month3", now, new Date("2027-01-10T00:00:00Z"));
    expect(startsAt.toISOString()).toBe("2027-01-10T00:00:00.000Z");
    expect(endsAt.toISOString()).toBe("2027-04-10T00:00:00.000Z");
  });
  it("until the exam ends on the exam end date, Douala time", () => {
    const { endsAt } = subscriptionPeriod("untilExam", now, null);
    expect(endsAt.toISOString()).toBe(new Date(`${ACADEMY_CONFIG.examEndDate}T23:59:59+01:00`).toISOString());
  });
});
