import "server-only";
import { cookies } from "next/headers";
import { isLevel, LEVEL_COOKIE, LEVELS } from "@/lib/level";
import { getOwnedPapers, type OwnedPaper } from "@/lib/ownedPapers";
import { reconcileUserPurchases } from "@/lib/payment/reconcile";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { GceLevel } from "@/lib/types";
import { getFreeQuizzes, type FreeQuizzes } from "./freeQuiz";
import { getProgress } from "./progressService";
import { getCredit } from "./referralService";
import { displayedStreak, doualaDate } from "./streak";
import { getSubscriptionSummary, reconcileUserSubscriptions } from "./subscriptionService";

export interface RecentSubject {
  id: string;
  name: string;
  /** Last finished session, e.g. 7 out of 10. */
  lastScore: { correct: number; total: number } | null;
  done: number;
  total: number;
}

export interface StudentSpace {
  /** Level being revised; null until the student has chosen. Everything below is for this level. */
  level: GceLevel | null;
  streak: number;
  xp: number;
  practisedToday: boolean;
  subscriptionEndsAt: Date | null;
  papers: OwnedPaper[];
  /** Invitation credit that can be used now. */
  creditFcfa: number;
  free: FreeQuizzes;
  /** A session started but not finished, to pick up where the student stopped. */
  unfinished: { sessionId: string; subjectName: string } | null;
  recentSubjects: RecentSubject[];
}

interface SessionRow {
  id: string;
  status: string;
  is_free: boolean;
  correct_count: number;
  question_ids: string[];
  academy_subjects: { id: string; name: string; level: GceLevel; is_published: boolean } | null;
}

/** Everything shown on the student's own home page, one level at a time. */
export async function getStudentSpace(userId: string, now: Date): Promise<StudentSpace> {
  // A payment approved after the page was closed is delivered here too.
  await Promise.all([reconcileUserSubscriptions(userId), reconcileUserPurchases(userId)]);
  const db = supabaseAdmin();
  const [cookieStore, subscriptions, papers, creditFcfa, progress, free, streakRes, sessionsRes] = await Promise.all([
    cookies(),
    getSubscriptionSummary(userId, now),
    getOwnedPapers(userId),
    getCredit(userId),
    getProgress(userId),
    getFreeQuizzes(userId),
    db
      .from("academy_streaks")
      .select("current_streak, longest_streak, last_active_date, xp_total")
      .eq("user_id", userId)
      .maybeSingle(),
    db
      .from("academy_sessions")
      .select("id, status, is_free, correct_count, question_ids, academy_subjects(id, name, level, is_published)")
      .eq("user_id", userId)
      .eq("is_preview", false)
      .order("started_at", { ascending: false })
      .limit(60),
  ]);
  const allSessions = ((sessionsRes.data ?? []) as unknown as SessionRow[]).filter((s) => s.academy_subjects?.is_published);

  // The student's own choice first, then what they pay for, practise or bought.
  const chosen = cookieStore.get(LEVEL_COOKIE)?.value;
  const paidLevels = LEVELS.filter((l) => subscriptions[l]);
  const level: GceLevel | null = isLevel(chosen)
    ? chosen
    : paidLevels.length === 1
      ? paidLevels[0]
      : (allSessions[0]?.academy_subjects?.level ?? papers[0]?.level ?? null);

  const sessions = allSessions.filter((s) => s.academy_subjects!.level === level);
  const recent = new Map<string, RecentSubject>();
  for (const s of sessions) {
    const subject = s.academy_subjects!;
    const entry = recent.get(subject.id) ?? { id: subject.id, name: subject.name, lastScore: null, done: progress.get(subject.id)?.done ?? 0, total: progress.get(subject.id)?.total ?? 0 };
    if (!entry.lastScore && s.status === "completed") {
      entry.lastScore = { correct: s.correct_count, total: s.question_ids.length };
    }
    recent.set(subject.id, entry);
  }

  const subscriptionEndsAt = level ? subscriptions[level] : null;
  // Only the very last session: older abandoned ones are not worth nagging about.
  const last = sessions[0];
  const streak = streakRes.data;
  return {
    level,
    streak: streak ? displayedStreak(streak, now) : 0,
    xp: streak?.xp_total ?? 0,
    practisedToday: streak?.last_active_date === doualaDate(now),
    subscriptionEndsAt,
    creditFcfa,
    free,
    papers: papers.filter((p) => p.level === level),
    unfinished:
      last && last.status === "active" && subscriptionEndsAt
        ? { sessionId: last.id, subjectName: last.academy_subjects!.name }
        : null,
    recentSubjects: [...recent.values()].slice(0, 4),
  };
}
