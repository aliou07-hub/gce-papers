import { ACADEMY_CONFIG, type AcademyPlanKey } from "./config";

export interface SubscriptionRow {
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

export function hasActiveSubscription(subs: SubscriptionRow[], now: Date): boolean {
  return subs.some((s) => isSubscriptionActive(s, now));
}

/**
 * Period a newly confirmed plan covers. Renewing before expiry stacks on top
 * of the current period instead of wasting the remaining days.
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
    const examEnd = new Date(`${ACADEMY_CONFIG.examEndDate}T23:59:59+01:00`);
    return { startsAt, endsAt: examEnd > startsAt ? examEnd : startsAt };
  }
  const endsAt = new Date(startsAt);
  endsAt.setUTCMonth(endsAt.getUTCMonth() + months);
  return { startsAt, endsAt };
}

export interface AccessDecision {
  allowed: boolean;
  /** Questions the next session may contain. */
  sessionSize: number;
  isFree: boolean;
  reason?: "free_allowance_used";
}

/**
 * Whether a student may start a session in a subject. Subscribers: always,
 * full session. Free users: only what remains of the one-time free
 * allowance for that subject, never more than a free session.
 */
export function decideSessionAccess(params: {
  subscribed: boolean;
  freeQuestionsUsedInSubject: number;
}): AccessDecision {
  if (params.subscribed) {
    return { allowed: true, sessionSize: ACADEMY_CONFIG.session.size, isFree: false };
  }
  const remaining = ACADEMY_CONFIG.free.questionsPerSubject - params.freeQuestionsUsedInSubject;
  if (remaining <= 0) {
    return { allowed: false, sessionSize: 0, isFree: true, reason: "free_allowance_used" };
  }
  return {
    allowed: true,
    sessionSize: Math.min(remaining, ACADEMY_CONFIG.session.freeSize),
    isFree: true,
  };
}
