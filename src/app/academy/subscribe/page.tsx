import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/app/AppHeader";
import { SubscribeFlow, type LevelOffer } from "@/components/academy/SubscribeFlow";
import { creditApplied, isPlanAvailable, paidPeriod } from "@/lib/academy/access";
import { ACADEMY_CONFIG, type AcademyPlanKey } from "@/lib/academy/config";
import {
  formatDoualaDate,
  getSubscriptionSummary,
  reconcileUserSubscriptions,
} from "@/lib/academy/subscriptionService";
import { isLevel, LEVELS } from "@/lib/level";
import { getCredit } from "@/lib/academy/referralService";
import { getStudentSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Subscribe — GCE Papers Academy" };

export default async function SubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string | string[] }>;
}) {
  const student = await getStudentSession();
  if (!student) redirect("/signed-out");

  // A payment approved after the page was closed is delivered here.
  await reconcileUserSubscriptions(student.sub);
  const now = new Date();
  const { level: asked } = await searchParams;
  const [summary, credit] = await Promise.all([getSubscriptionSummary(student.sub, now), getCredit(student.sub)]);

  const offers: LevelOffer[] = LEVELS.map((level) => {
    const endsAt = summary[level];
    return {
      level,
      activeUntil: endsAt ? formatDoualaDate(endsAt) : null,
      plans: (Object.keys(ACADEMY_CONFIG.plans) as AcademyPlanKey[])
        .filter((key) => isPlanAvailable(key, now, endsAt))
        .map((key) => ({
          key,
          label: ACADEMY_CONFIG.plans[key].label,
          fullPriceFcfa: ACADEMY_CONFIG.plans[key].priceFcfa[level],
          priceFcfa: ACADEMY_CONFIG.plans[key].priceFcfa[level] - creditApplied(ACADEMY_CONFIG.plans[key].priceFcfa[level], credit),
          accessUntil: formatDoualaDate(paidPeriod(key, now, endsAt).endsAt),
        })),
    };
  });

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-16 pt-6">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/academy" className="text-sm text-ink-dim">
            ← Academy
          </Link>
          <SubscribeFlow offers={offers} initialLevel={isLevel(asked) ? asked : null} />
        </div>
      </main>
    </>
  );
}
