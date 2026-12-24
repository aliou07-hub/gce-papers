import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StartSessionButton } from "@/components/academy/StartSessionButton";
import { Confetti } from "@/components/space/Confetti";
import { CountUp } from "@/components/space/CountUp";
import { Mola } from "@/components/space/Mola";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { getBlockReport } from "@/lib/academy/progressService";
import { isSubscribed } from "@/lib/academy/repo";
import { getSubject } from "@/lib/academy/sessionService";
import { getStudentSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "My 50-question result — GCE Papers" };

const RADIUS = 70;
const CIRCLE = 2 * Math.PI * RADIUS;

export default async function BlockReportPage({ params }: { params: Promise<{ subjectId: string; block: string }> }) {
  const student = await getStudentSession();
  if (!student) return null; // middleware guards this route
  const { subjectId, block: rawBlock } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(subjectId) || !/^[1-9]\d{0,3}$/.test(rawBlock)) notFound();
  const block = Number(rawBlock);
  const subject = await getSubject(subjectId, false);
  if (!subject) notFound();
  // Answers belong to the subscription, like the questions.
  if (!(await isSubscribed(student.sub, subject.level, new Date()))) redirect(`/academy/subjects/${subject.id}`);
  const report = await getBlockReport(student.sub, subject.id, block);
  if (!report) notFound();

  const size = ACADEMY_CONFIG.session.reportEvery;
  const pct = Math.round((report.correct / size) * 100);
  const stars = pct >= 80 ? 3 : pct >= 60 ? 2 : pct >= 40 ? 1 : 0;
  const message = ["Every expert started here. Keep going!", "Good start, you are climbing!", "Great work, almost at the top!", "GCE champion!"][stars];
  const best = Math.max(...report.series.map((s) => s.correct / s.total));

  return (
    <main className="flex-1 bg-white px-5 pb-16 pt-8">
      {pct >= 60 && <Confetti />}
      <div className="stagger mx-auto w-full max-w-md">
        <div className="text-center">
          <Mola size={110} mood={pct >= 40 ? "cheer" : "happy"} className="mx-auto" />
          <p className="text-sm font-semibold uppercase tracking-wide text-ink-faint">
            {subject.name} · questions {(block - 1) * size + 1} to {block * size}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-ink">{message}</h1>
        </div>

        <div className="relative mx-auto mt-6 h-[180px] w-[180px]" role="img" aria-label={`${report.correct} right answers out of ${size}`}>
          <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="90" cy="90" r={RADIUS} fill="none" strokeWidth="16" className="stroke-bg-mid" />
            <circle
              cx="90"
              cy="90"
              r={RADIUS}
              fill="none"
              strokeWidth="16"
              strokeLinecap="round"
              strokeDasharray={CIRCLE}
              className={`score-ring ${pct >= 40 ? "stroke-accent-o" : "stroke-accent-a"}`}
              style={{ "--ring-full": CIRCLE, "--ring-end": CIRCLE * (1 - report.correct / size) } as React.CSSProperties}
            />
          </svg>
          <p className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
            <span className="text-5xl font-bold text-ink">
              <CountUp to={report.correct} ms={1500} delay={300} />
            </span>
            <span className="text-sm font-semibold text-ink-dim">out of {size}</span>
          </p>
        </div>

        <p className="mt-4 flex justify-center gap-2 text-4xl" role="img" aria-label={`${stars} stars out of 3`}>
          {[1, 2, 3].map((n) => (
            <span key={n} className={n <= stars ? "star-pop" : "opacity-20 grayscale"} style={{ animationDelay: `${1200 + n * 250}ms` }} aria-hidden="true">
              ⭐
            </span>
          ))}
        </p>

        <div>
          <h2 className="mt-8 text-lg font-bold text-ink">My series</h2>
          <div className="mt-3 flex h-32 items-end gap-2">
            {report.series.map((s, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-xs font-bold text-ink">
                  {s.correct}/{s.total}
                </span>
                <span
                  className={`bar-up w-full rounded-t-xl ${s.correct / s.total === best ? "bg-accent-o" : "bg-accent-b"}`}
                  style={{ height: `${Math.max(6, (s.correct / s.total) * 80)}%`, animationDelay: `${500 + i * 120}ms` }}
                />
              </div>
            ))}
          </div>
        </div>

        <StartSessionButton subjectId={subject.id} level={subject.level} label="Next 10 questions" className="mt-8 w-full py-3.5 text-base" />
        <Link href="/invite" className="mt-3 block py-2 text-center text-base font-semibold text-accent-b">
          🎁 Invite a friend and win credit
        </Link>

        <div>
          <h2 className="mt-8 text-lg font-bold text-ink">The {size} answers</h2>
          <ol className="mt-3 flex flex-col gap-3">
            {report.items.map((q, i) => (
              <li key={`${q.questionId}-${i}`} className={`rounded-2xl border-2 p-4 ${q.correct ? "border-accent-o/30 bg-accent-o/5" : "border-danger/25 bg-danger/5"}`}>
                <p className="whitespace-pre-line text-[15px] font-semibold leading-snug text-ink">
                  <span className={q.correct ? "text-accent-o" : "text-danger"} aria-label={q.correct ? "Right" : "Wrong"}>
                    {q.correct ? "✓" : "✗"}
                  </span>{" "}
                  {i + 1}. {q.text}
                </p>
                {!q.correct && q.yourAnswer && <p className="mt-2 text-sm text-danger">You said: {q.yourAnswer}</p>}
                {q.rightAnswer && <p className="mt-1 text-sm font-semibold text-accent-o">Answer: {q.rightAnswer}</p>}
                {q.explanation && <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-dim">{q.explanation}</p>}
              </li>
            ))}
          </ol>
        </div>

        <Link href="/space" className="mt-6 block py-2 text-center text-base font-semibold text-accent-b">
          Back to my space
        </Link>
      </div>
    </main>
  );
}
