import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/app/AppHeader";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { StartSessionButton } from "@/components/academy/StartSessionButton";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import { Button } from "@/components/ui/Button";
import { getFreeQuizzes } from "@/lib/academy/freeQuiz";
import { getProgress } from "@/lib/academy/progressService";
import { isSubscribed } from "@/lib/academy/repo";
import { getSubject } from "@/lib/academy/sessionService";
import { LEVEL_LABEL } from "@/lib/level";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { subjectIcon } from "@/lib/academy/subjectIcon";

export const dynamic = "force-dynamic";

export default async function AcademySubjectPage({ params }: { params: Promise<{ subjectId: string }> }) {
  const student = await getStudentSession();
  if (!student) redirect("/signed-out");
  const { subjectId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(subjectId)) notFound();
  const preview = !!(await getAdminSession());
  const subject = await getSubject(subjectId, preview);
  if (!subject) notFound();
  const [subscribed, allProgress] = await Promise.all([
    isSubscribed(student.sub, subject.level, new Date()),
    getProgress(student.sub),
  ]);
  const progress = allProgress.get(subject.id);
  const free = subscribed ? null : await getFreeQuizzes(student.sub);
  const openHere = !!free?.open.some((q) => q.subjectId === subject.id);
  const left = free?.left ?? 0;

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-16 pt-6">
        <div className="stagger mx-auto w-full max-w-sm">
          <Link href="/academy" className="text-sm text-ink-dim">
            ← All subjects
          </Link>
          <p className="mt-4 text-5xl" aria-hidden="true">
            {subjectIcon(subject.name)}
          </p>
          <h1 className="mt-2 text-2xl font-bold text-ink">{subject.name}</h1>
          <p className="text-sm text-ink-dim">{LEVEL_LABEL[subject.level]}</p>

          {subscribed && progress && progress.total > 0 && (
            <div className="mt-4">
              <p className="flex justify-between text-sm font-semibold text-ink">
                <span>{progress.done} questions done</span>
                <span className="text-ink-dim">{progress.total}</span>
              </p>
              <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-bg-mid">
                <div className="grow-bar h-full rounded-full bg-accent-o" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
            </div>
          )}

          <GlassPanel className="mt-6 p-5">
            {subscribed || openHere || left > 0 ? (
              <>
                <p className="text-lg font-bold text-ink">{subscribed ? "Ready?" : "🎁 Free quiz"}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-dim">
                  {subscribed
                    ? `A series of ${ACADEMY_CONFIG.session.size} questions. Tap the answer you think is right, then tap Check.`
                    : openHere
                      ? "You have started this quiz. Finish it here."
                      : `${ACADEMY_CONFIG.free.questionsPerQuiz} questions. You have ${left} free ${left === 1 ? "quiz" : "quizzes"} left, in the subjects you like. Tap the answer you think is right, then tap Check.`}
                </p>
                <StartSessionButton
                  subjectId={subject.id}
                  level={subject.level}
                  label={subscribed ? undefined : openHere ? "Continue my free quiz" : "Start a free quiz"}
                />
              </>
            ) : (
              <>
                {free?.given && (
                  <p className="mb-3 rounded-2xl bg-accent-o/10 px-3 py-2 text-sm font-semibold text-ink">
                    You have used your free quizzes. Subscribe to keep practising.
                  </p>
                )}
                <p className="text-lg font-bold text-ink">🔒 {LEVEL_LABEL[subject.level]} subscription</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-dim">
                  {progress?.total ?? 0} {subject.name} questions with their answers, and every other {LEVEL_LABEL[subject.level]} subject, from{" "}
                  {ACADEMY_CONFIG.plans.month1.priceFcfa[subject.level].toLocaleString("en-US")} FCFA a month.
                </p>
                <Link href={`/academy/subscribe?level=${subject.level}`} className="mt-4 block">
                  <Button className="w-full py-3.5 text-base">See the plans</Button>
                </Link>
              </>
            )}
          </GlassPanel>

          {subscribed && progress && progress.blocks.length > 0 && (
            <div>
              <h2 className="mt-7 text-lg font-bold text-ink">My {ACADEMY_CONFIG.session.reportEvery}-question results</h2>
              <div className="mt-3 flex flex-col gap-2.5">
                {progress.blocks.map((correct, i) => (
                  <Link
                    key={i}
                    href={`/academy/subjects/${subject.id}/report/${i + 1}`}
                    className="tap-card flex items-center justify-between rounded-2xl border-2 border-glass-border bg-white px-4 py-3.5"
                  >
                    <span className="font-semibold text-ink">
                      Questions {i * ACADEMY_CONFIG.session.reportEvery + 1} to {(i + 1) * ACADEMY_CONFIG.session.reportEvery}
                    </span>
                    <span className="text-lg font-bold text-accent-b">
                      {correct}/{ACADEMY_CONFIG.session.reportEvery} →
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
