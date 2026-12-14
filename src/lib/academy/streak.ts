import { ACADEMY_CONFIG } from "./config";

/** Calendar date ("YYYY-MM-DD") of an instant, in Africa/Douala time. */
export function doualaDate(instant: Date, timeZone: string = ACADEMY_CONFIG.timeZone): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Whole days from date a to date b (both "YYYY-MM-DD"). */
export function daysBetween(a: string, b: string): number {
  const toUtc = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

export interface StreakState {
  current_streak: number;
  longest_streak: number;
  last_active_date: string | null;
}

export interface StreakUpdate extends StreakState {
  /** True the first time the student practises on a given Douala day. */
  newStreakDay: boolean;
  /** True if the previous streak was broken before this activity. */
  streakWasLost: boolean;
}

/**
 * Applies one practice activity at `now` to a streak. Same Douala day: no
 * change. Next day: +1. Gap of 2+ days: restart at 1.
 */
export function applyActivity(state: StreakState, now: Date): StreakUpdate {
  const today = doualaDate(now);
  if (!state.last_active_date) {
    return { current_streak: 1, longest_streak: Math.max(1, state.longest_streak), last_active_date: today, newStreakDay: true, streakWasLost: false };
  }
  const gap = daysBetween(state.last_active_date, today);
  if (gap <= 0) {
    return { ...state, newStreakDay: false, streakWasLost: false };
  }
  const current = gap === 1 ? state.current_streak + 1 : 1;
  return {
    current_streak: current,
    longest_streak: Math.max(state.longest_streak, current),
    last_active_date: today,
    newStreakDay: true,
    streakWasLost: gap > 1 && state.current_streak > 0,
  };
}

/** The streak to display right now: 0 if the student missed a whole day. */
export function displayedStreak(state: StreakState, now: Date): number {
  if (!state.last_active_date) return 0;
  return daysBetween(state.last_active_date, doualaDate(now)) <= 1 ? state.current_streak : 0;
}
