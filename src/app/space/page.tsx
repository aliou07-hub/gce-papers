import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/app/AppHeader";
import { OwnedPaperCard } from "@/components/app/OwnedPaperCard";
import { LevelSwitch } from "@/components/space/LevelSwitch";
import { Mola } from "@/components/space/Mola";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { getStudentSpace } from "@/lib/academy/spaceService";
import { subjectIcon } from "@/lib/academy/subjectIcon";
import { formatDoualaDate } from "@/lib/academy/subscriptionService";
import { getStudentSession } from "@/lib/auth/session";
import { LEVEL_LABEL } from "@/lib/level";

export const dynamic = "force-dynamic";
export const metadata = { title: "My space — GCE Papers" };

function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: ACADEMY_CONFIG.timeZone }).format(now)
  );
  return hour < 12 ? "Good morning!" : hour < 18 ? "Good afternoon!" : "Good evening!";
}

export default async function SpacePage() {
  const student = await getStudentSession();
  if (!student) redirect("/signed-out");
  const now = new Date();
  const space = await getStudentSpace(student.sub, now);
  const { level } = space;

  if (!level) {
    return (
      <>
        <AppHeader />
        <main className="flex-1 px-5 pb-20 pt-6">
          <div className="stagger mx-auto w-full max-w-sm text-center">
            <Mola size={120} className="mx-auto" />
            <h1 className="mt-3 text-2xl font-bold text-ink">Which exam are you preparing?</h1>
            <p className="mt-1 text-sm text-ink-dim">Tap your level. You can change it later.</p>
            <LevelSwitch level={null} className="mt-6" />
          </div>
        </main>
      </>
    );
  }

  const lastSubject = space.recentSubjects[0];

  const { left, open } = space.free;
  const next = !space.subscriptionEndsAt && open.length > 0
    ? { href: `/academy/session/${open[0].sessionId}`, title: "Finish your free quiz", text: open[0].subjectName, button: "Continue" }
    : !space.subscriptionEndsAt && left > 0
    ? { href: "/academy", title: "🎁 A gift for you", text: `${left} free ${left === 1 ? "quiz" : "quizzes"} left, in the subjects you like`, button: "Choose a subject" }
    : !space.subscriptionEndsAt
    ? { href: `/academy/subscribe?level=${level}`, title: `Open every ${LEVEL_LABEL[level]} quiz`, text: `From ${ACADEMY_CONFIG.plans.month1.priceFcfa[level].toLocaleString("en-US")} FCFA a month`, button: "See the plans" }
    : space.unfinished
    ? { href: `/academy/session/${space.unfinished.sessionId}`, title: "Finish your quiz", text: space.unfinished.subjectName, button: "Continue" }
    : lastSubject
      ? { href: `/academy/subjects/${lastSubject.id}`, title: space.practisedToday ? "Want to do one more?" : "Your quiz of the day", text: lastSubject.name, button: "Play" }
      : { href: "/academy", title: "Start your first quiz", text: "Choose a subject. Questions come 10 by 10.", button: "Choose a subject" };

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-20 pt-6">
        <div className="stagger mx-auto w-full max-w-sm">
          <div className="flex items-center gap-3">
            <Mola size={84} mood={space.practisedToday ? "cheer" : "happy"} className="shrink-0" />
            <div>
              <h1 className="text-2xl font-bold text-ink">{greeting(now)}</h1>
              <p className="mt-0.5 text-sm leading-snug text-ink-dim">
                {space.practisedToday
                  ? "Well done, you have practised today."
                  : "I'm Mola. Let's do one short quiz today."}
              </p>
            </div>
          </div>

          <LevelSwitch level={level} className="mt-4" />

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-accent-a/10 px-4 py-3">
              <p className="text-xl font-bold text-ink">
                <span className={space.streak > 0 ? "flame" : "opacity-40"} aria-hidden="true">
                  🔥
                </span>{" "}
                {space.streak}
              </p>
              <p className="text-xs font-medium text-ink-dim">{space.streak === 1 ? "day in a row" : "days in a row"}</p>
            </div>
            <div className="rounded-2xl bg-accent-b/10 px-4 py-3">
              <p className="text-xl font-bold text-ink">
                <span aria-hidden="true">⭐</span> {space.xp.toLocaleString("en-US")}
              </p>
              <p className="text-xs font-medium text-ink-dim">points</p>
            </div>
          </div>

          <Link href={next.href} className="tap-card mt-4 block rounded-3xl bg-accent-b p-5 text-white">
            <p className="text-sm font-semibold text-white/85">{next.title}</p>
            <p className="mt-1 text-xl font-bold leading-snug">{next.text}</p>
            <span className="nudge mt-4 flex items-center justify-center rounded-2xl bg-white py-3 text-base font-bold text-accent-b">
              {next.button} →
            </span>
          </Link>

          <h2 className="mt-7 text-lg font-bold text-ink">What do you want to do?</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Tile href="/academy" icon="🎯" title="Practise" text={`${LEVEL_LABEL[level]} quizzes`} />
            <Tile href={`/level/${level}/year`} icon="📄" title="Past papers" text={`Read and buy ${LEVEL_LABEL[level]} papers`} />
            <Tile
              href="/purchases"
              icon="🗂️"
              title="My papers"
              text={space.papers.length === 0 ? "Papers you buy are kept here" : `${space.papers.length} bought`}
            />
            <Tile
              href={`/academy/subscribe?level=${level}`}
              icon="🔓"
              title={space.subscriptionEndsAt ? `My ${LEVEL_LABEL[level]} plan` : `Subscribe to ${LEVEL_LABEL[level]}`}
              text={space.subscriptionEndsAt ? `Open until ${formatDoualaDate(space.subscriptionEndsAt)}` : `From ${ACADEMY_CONFIG.plans.month1.priceFcfa[level].toLocaleString("en-US")} FCFA a month`}
            />
          </div>

          <Link href="/invite" className="tap-card mt-4 flex items-center gap-4 rounded-3xl border-2 border-accent-o/40 bg-accent-o/10 p-4">
            <span className="flame text-4xl" aria-hidden="true">
              🎁
            </span>
            <span>
              <span className="block font-bold leading-tight text-ink">Invite a friend, pay less</span>
              <span className="mt-0.5 block text-xs leading-snug text-ink-dim">
                {space.creditFcfa > 0
                  ? `You have ${space.creditFcfa.toLocaleString("en-US")} FCFA of credit`
                  : `Win ${ACADEMY_CONFIG.referral.rewardPercent}% credit when your friend subscribes`}
              </span>
            </span>
          </Link>

          {space.papers.length > 0 && (
            <>
              <h2 className="mt-7 text-lg font-bold text-ink">My {LEVEL_LABEL[level]} papers</h2>
              <div className="mt-3 flex flex-col gap-3">
                {space.papers.slice(0, 3).map((p) => (
                  <OwnedPaperCard key={p.id} paper={p} />
                ))}
              </div>
              {space.papers.length > 3 && (
                <Link href="/purchases" className="mt-3 block py-2 text-center text-sm font-semibold text-accent-b">
                  See all my papers →
                </Link>
              )}
            </>
          )}

          {space.recentSubjects.length > 0 && (
            <>
              <h2 className="mt-7 text-lg font-bold text-ink">My subjects</h2>
              <div className="mt-3 flex flex-col gap-2.5">
                {space.recentSubjects.map((s) => {
                  const pct = Math.round((s.done / Math.max(1, s.total)) * 100);
                  return (
                    <Link
                      key={s.id}
                      href={`/academy/subjects/${s.id}`}
                      className="tap-card flex items-center gap-3 rounded-2xl border-2 border-glass-border bg-white p-3.5"
                    >
                      <span className="text-2xl" aria-hidden="true">
                        {subjectIcon(s.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold leading-tight text-ink">{s.name}</span>
                        <span className="block text-xs text-ink-dim">
                          {s.lastScore ? `Last score ${s.lastScore.correct}/${s.lastScore.total}` : "Not finished yet"} · {s.done}/{s.total} questions done
                        </span>
                        <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-bg-mid">
                          <span className="grow-bar block h-full rounded-full bg-accent-o" style={{ width: `${pct}%` }} />
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </main>
    </>
  );
}

function Tile({ href, icon, title, text }: { href: string; icon: string; title: string; text: string }) {
  return (
    <Link href={href} className="tap-card block rounded-3xl border-2 border-glass-border bg-white p-4">
      <span className="text-3xl" aria-hidden="true">
        {icon}
      </span>
      <span className="mt-2 block font-bold leading-tight text-ink">{title}</span>
      <span className="mt-0.5 block text-xs leading-snug text-ink-dim">{text}</span>
    </Link>
  );
}
