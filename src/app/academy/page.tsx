import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/app/AppHeader";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { LevelSwitch } from "@/components/space/LevelSwitch";
import { Button } from "@/components/ui/Button";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import { listSubjects } from "@/lib/academy/sessionService";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { subjectIcon } from "@/lib/academy/subjectIcon";
import { LEVEL_LABEL } from "@/lib/level";
import { getStudentSpace } from "@/lib/academy/spaceService";
import { formatDoualaDate } from "@/lib/academy/subscriptionService";

export const dynamic = "force-dynamic";
export const metadata = { title: "Academy — GCE Papers" };

export default async function AcademyHome() {
  const student = await getStudentSession();
  if (!student) redirect("/signed-out");
  const preview = !!(await getAdminSession());
  const [allSubjects, space] = await Promise.all([
    listSubjects(preview),
    getStudentSpace(student.sub, new Date()),
  ]);
  const { level } = space;
  const free = space.subscriptionEndsAt ? { left: 0, open: [] } : space.free;
  const subjects = allSubjects.filter((s) => s.level === level);

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-16 pt-6">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-2xl font-bold text-ink">{level ? "Choose a subject" : "Which exam are you preparing?"}</h1>
          <p className="mt-1 text-sm text-ink-dim">
            {level
              ? free.left > 0
                ? `🎁 ${free.left} free ${free.left === 1 ? "quiz" : "quizzes"} left. Tap the subject you like.`
                : "Tap a subject. Questions come 10 by 10, with the right answer straight away."
              : "Tap your level to see its subjects. You can change it later."}
          </p>

          <LevelSwitch level={level} className="mt-5" />

          {free.open.map((q) => (
            <Link key={q.sessionId} href={`/academy/session/${q.sessionId}`} className="tap-card mt-3 block rounded-2xl bg-accent-o-deep px-4 py-3 font-bold text-white">
              🎁 Finish your free quiz: {q.subjectName} →
            </Link>
          ))}

          {level && (
            <Link href={`/academy/subscribe?level=${level}`} className="mt-3 block">
              <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-accent-a/30 bg-accent-a/5 px-4 py-3">
                {space.subscriptionEndsAt ? (
                  <p className="text-sm text-ink">
                    <span className="font-bold">{LEVEL_LABEL[level]} open</span> until {formatDoualaDate(space.subscriptionEndsAt)}
                  </p>
                ) : (
                  <p className="text-sm text-ink">
                    <span className="font-bold">🔒 {LEVEL_LABEL[level]}</span> · from{" "}
                    {ACADEMY_CONFIG.plans.month1.priceFcfa[level].toLocaleString("en-US")} FCFA a month
                  </p>
                )}
                <span className="shrink-0 text-sm font-bold text-accent-a">
                  {space.subscriptionEndsAt ? "Extend" : "Subscribe"} →
                </span>
              </div>
            </Link>
          )}

          {level && subjects.length === 0 && (
            <GlassPanel className="mt-6 p-6 text-center">
              <p className="text-4xl" aria-hidden="true">
                🎯
              </p>
              <p className="mt-2 text-lg font-bold text-ink">Practice questions are on their way</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-dim">
                The first subjects are being prepared and checked. You&apos;ll find them right here
                soon. Meanwhile, revise with real past papers.
              </p>
              <Link href="/level" className="mt-5 block">
                <Button className="w-full py-3.5 text-base">Browse past papers</Button>
              </Link>
            </GlassPanel>
          )}

          <div key={level} className="stagger mt-4 grid grid-cols-2 gap-3">
            {subjects.map((s) => (
              <Link
                key={s.id}
                href={`/academy/subjects/${s.id}`}
                className="tap-card flex min-h-[112px] flex-col justify-between rounded-3xl border-2 border-glass-border bg-white p-4"
              >
                <span className="text-3xl" aria-hidden="true">
                  {subjectIcon(s.name)}
                </span>
                <span className="mt-2 text-[15px] font-bold leading-tight text-ink">{s.name}</span>
                {!s.is_published && <span className="mt-1 text-xs font-semibold text-accent-b">Hidden · admin preview</span>}
              </Link>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
