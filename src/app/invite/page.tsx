import { redirect } from "next/navigation";
import Link from "next/link";
import { headers } from "next/headers";
import { AppHeader } from "@/components/app/AppHeader";
import { CountUp } from "@/components/space/CountUp";
import { Mola } from "@/components/space/Mola";
import { ShareInvite } from "@/components/space/ShareInvite";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { getReferralSummary } from "@/lib/academy/referralService";
import { getStudentSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invite a friend — GCE Papers" };

export default async function InvitePage() {
  const student = await getStudentSession();
  if (!student) redirect("/signed-out");
  const [summary, h] = await Promise.all([getReferralSummary(student.sub), headers()]);
  const host = h.get("host") ?? "www.gcepapers.site";
  const link = `${host.startsWith("localhost") ? "http" : "https"}://${host}/r/${summary.code}`;
  const { rewardPercent, maxCreditPercent } = ACADEMY_CONFIG.referral;
  const example = ACADEMY_CONFIG.plans.untilExam.priceFcfa.A_LEVEL;

  const steps = [
    "Send your link to a friend.",
    "Your friend creates an account with it and pays a first subscription.",
    `You get ${rewardPercent}% of that payment as credit. It lowers your next subscription.`,
  ];

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-20 pt-6">
        <div className="stagger mx-auto w-full max-w-sm">
          <div className="text-center">
            <Mola size={110} mood="cheer" className="mx-auto" />
            <h1 className="mt-2 text-2xl font-bold text-ink">Learn together, pay less</h1>
          </div>

          <div className="mt-5 rounded-3xl bg-accent-o p-5 text-center text-white">
            <p className="text-sm font-semibold text-white/90">My credit</p>
            <p className="mt-1 text-4xl font-bold">
              <CountUp to={summary.creditFcfa} delay={200} /> FCFA
            </p>
            <p className="mt-2 text-sm text-white/90">
              {summary.joined} {summary.joined === 1 ? "friend" : "friends"} joined · {summary.subscribed} subscribed
            </p>
          </div>

          <div className="mt-6">
            <ShareInvite link={link} />
          </div>

          <ol className="mt-7 flex flex-col gap-3">
            {steps.map((s, i) => (
              <li key={s} className="flex items-start gap-3 text-[15px] leading-snug text-ink">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-a text-sm font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
          <p className="mt-5 rounded-2xl bg-bg-mid p-4 text-sm leading-relaxed text-ink-dim">
            Example: a friend pays {example.toLocaleString("en-US")} FCFA, you get{" "}
            {((example * rewardPercent) / 100).toLocaleString("en-US")} FCFA of credit. Credit pays up to {maxCreditPercent}% of a
            subscription. It cannot be changed into money.
          </p>

          {summary.creditFcfa > 0 && (
            <Link href="/academy/subscribe" className="mt-5 block py-2 text-center text-base font-semibold text-accent-b">
              Use my credit →
            </Link>
          )}
        </div>
      </main>
    </>
  );
}
