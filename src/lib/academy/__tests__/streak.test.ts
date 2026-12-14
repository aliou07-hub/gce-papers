import { describe, expect, it } from "vitest";
import { applyActivity, daysBetween, displayedStreak, doualaDate } from "../streak";

const fresh = { current_streak: 0, longest_streak: 0, last_active_date: null };

describe("doualaDate (Africa/Douala, UTC+1)", () => {
  it("23:30 UTC is already the next day in Douala", () => {
    expect(doualaDate(new Date("2026-12-14T23:30:00Z"))).toBe("2026-12-15");
  });
  it("22:59 UTC is still the same day in Douala", () => {
    expect(doualaDate(new Date("2026-12-14T22:59:00Z"))).toBe("2026-12-14");
  });
  it("handles year end", () => {
    expect(doualaDate(new Date("2026-12-31T23:10:00Z"))).toBe("2027-01-01");
  });
});

describe("daysBetween", () => {
  it("counts across months and leap days", () => {
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
  });
});

describe("applyActivity", () => {
  it("first ever practice starts a 1-day streak", () => {
    const r = applyActivity(fresh, new Date("2026-12-14T10:00:00Z"));
    expect(r).toMatchObject({ current_streak: 1, longest_streak: 1, last_active_date: "2026-12-14", newStreakDay: true });
  });

  it("a second session the same Douala day changes nothing", () => {
    const s = { current_streak: 3, longest_streak: 5, last_active_date: "2026-12-14" };
    const r = applyActivity(s, new Date("2026-12-14T21:00:00Z"));
    expect(r).toMatchObject({ current_streak: 3, longest_streak: 5, newStreakDay: false });
  });

  it("practice on the next Douala day extends the streak", () => {
    const s = { current_streak: 3, longest_streak: 3, last_active_date: "2026-12-14" };
    // 23:30 UTC on the 14th = 00:30 on the 15th in Douala
    const r = applyActivity(s, new Date("2026-12-14T23:30:00Z"));
    expect(r).toMatchObject({ current_streak: 4, longest_streak: 4, last_active_date: "2026-12-15", newStreakDay: true });
  });

  it("missing a whole day restarts at 1 and keeps the longest", () => {
    const s = { current_streak: 7, longest_streak: 7, last_active_date: "2026-12-10" };
    const r = applyActivity(s, new Date("2026-12-12T08:00:00Z"));
    expect(r).toMatchObject({ current_streak: 1, longest_streak: 7, streakWasLost: true });
  });

  it("a clock going backwards never breaks a streak", () => {
    const s = { current_streak: 2, longest_streak: 2, last_active_date: "2026-12-15" };
    expect(applyActivity(s, new Date("2026-12-14T08:00:00Z")).current_streak).toBe(2);
  });
});

describe("displayedStreak", () => {
  const s = { current_streak: 4, longest_streak: 4, last_active_date: "2026-12-14" };
  it("still shows the streak the next day (not yet practised today)", () => {
    expect(displayedStreak(s, new Date("2026-12-15T12:00:00Z"))).toBe(4);
  });
  it("shows 0 once a full day is missed", () => {
    expect(displayedStreak(s, new Date("2026-12-16T12:00:00Z"))).toBe(0);
  });
});
