import { ACADEMY_CONFIG, type AcademyPlanKey } from "./config";
import { doualaDate } from "./streak";
import type { GceLevel } from "@/lib/types";

/** Typed as a plain number: 0 today, but the free trial can be switched back on. */
export const FREE_QUESTIONS: number = ACADEMY_CONFIG.free.questionsPerSubject;

export interface SubscriptionRow {
  level: GceLevel;
  payment_status: "pending" | "confirmed" | "failed";
  starts_at: string | null;
  ends_at: string | null;
}

/** A subscription counts only if paid and `now` is inside its period. */
export function isSubscriptionActive(sub: SubscriptionRow, now: Date): boolean {
  if (sub.payment_status !== "confirmed" || !sub.starts_at || !sub.ends_at) return false;
  const t = now.getTime();
  return new Date(sub.starts_at).getTime() <= t && t < new Date(sub.ends_at).getTime();
}

/** An O Level subscription never opens A Level, and the other way round. */
export function hasActiveSubscription(subs: SubscriptionRow[], level: GceLevel, now: Date): boolean {
  return subs.some((s) => s.level === level && isSubscriptionActive(s, now));
}

/**
 * Whether an unfinished quiz may still be opened and answered. Paid quizzes
 * need a current subscription to their level: quizzes opened in advance
 * cannot be kept for after the end date. One begun just before is not cut off.
 */
export function mayContinueSession(
  session: { is_free: boolean; is_preview: boolean; started_at: string },
  subscribedToLevel: boolean,
  now: Date
): boolean {
  if (session.is_preview || subscribedToLevel) return true;
  if (session.is_free) return FREE_QUESTIONS > 0;
  return now.getTime() - new Date(session.started_at).getTime() < ACADEMY_CONFIG.finishGraceMinutes * 60_000;
}

/**
 * Period a newly confirmed plan covers. Renewing before expiry stacks on top
 * of the current period instead of wasting the remaining days. The last day
 * is included in full, whatever the hour of the payment.
 */
export function subscriptionPeriod(
  plan: AcademyPlanKey,
  confirmedAt: Date,
  currentEnd: Date | null
): { startsAt: Date; endsAt: Date } {
  const startsAt = currentEnd && currentEnd > confirmedAt ? currentEnd : confirmedAt;
  const months = ACADEMY_CONFIG.plans[plan].months;
  if (months === null) {
    // "Until the exam": end of examEndDate in Douala time (UTC+1, no DST).
    const end = examEnd();
    return { startsAt, endsAt: end > startsAt ? end : startsAt };
  }
  const endsAt = new Date(startsAt);
  endsAt.setUTCMonth(endsAt.getUTCMonth() + months);
  return { startsAt, endsAt: new Date(`${doualaDate(endsAt)}T23:59:59+01:00`) };
}

/** End of the "until the exam" plan: last second of examEndDate, Douala time. */
export function examEnd(): Date {
  return new Date(`${ACADEMY_CONFIG.examEndDate}T23:59:59+01:00`);
}

/** Latest end among the student's paid periods for this level that are not over yet. */
export function currentSubscriptionEnd(subs: SubscriptionRow[], level: GceLevel, now: Date): Date | null {
  let latest: Date | null = null;
  for (const s of subs) {
    if (s.level !== level || s.payment_status !== "confirmed" || !s.ends_at) continue;
    const end = new Date(s.ends_at);
    if (end > now && (!latest || end > latest)) latest = end;
  }
  return latest;
}

/** "Until the exam" is not sold once the student is already covered until then. */
export function isPlanAvailable(plan: AcademyPlanKey, now: Date, currentEnd: Date | null): boolean {
  if (ACADEMY_CONFIG.plans[plan].months !== null) return true;
  return examEnd() > (currentEnd && currentEnd > now ? currentEnd : now);
}

/**
 * Period to grant for money actually received. Same as subscriptionPeriod,
 * except that it is never empty: if "until the exam" adds nothing (paid twice,
 * or confirmed after the exam), the student gets one month instead.
 */
export function paidPeriod(
  plan: AcademyPlanKey,
  confirmedAt: Date,
  currentEnd: Date | null
): { startsAt: Date; endsAt: Date } {
  const period = subscriptionPeriod(plan, confirmedAt, currentEnd);
  return period.endsAt > period.startsAt ? period : subscriptionPeriod("month1", confirmedAt, currentEnd);
}

/** Part of a price paid with invitation credit (same rule as academy_start_subscription in the database). */
export function creditApplied(priceFcfa: number, creditFcfa: number): number {
  return Math.min(Math.max(0, creditFcfa), Math.floor((priceFcfa * ACADEMY_CONFIG.referral.maxCreditPercent) / 100));
}

export interface AccessDecision {
  allowed: boolean;
  /** Questions the next session may contain. */
  sessionSize: number;
  isFree: boolean;
  reason?: "free_allowance_used" | "subscription_needed";
}

/**
 * Whether a student may start a session in a subject. Subscribers: always,
 * full session. Free users: only what remains of the one-time free
 * allowance for that subject, never more than a free session.
 */
export function decideSessionAccess(
  params: { subscribed: boolean; freeQuestionsUsedInSubject: number },
  freeQuestions: number = FREE_QUESTIONS
): AccessDecision {
  if (params.subscribed) {
    return { allowed: true, sessionSize: ACADEMY_CONFIG.session.size, isFree: false };
  }
  if (freeQuestions <= 0) return { allowed: false, sessionSize: 0, isFree: false, reason: "subscription_needed" };
  const remaining = freeQuestions - params.freeQuestionsUsedInSubject;
  if (remaining <= 0) {
    return { allowed: false, sessionSize: 0, isFree: true, reason: "free_allowance_used" };
  }
  return {
    allowed: true,
    sessionSize: Math.min(remaining, ACADEMY_CONFIG.session.freeSize),
    isFree: true,
  };
}
