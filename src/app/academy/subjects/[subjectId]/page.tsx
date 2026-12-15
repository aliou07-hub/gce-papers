import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app/AppHeader";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { StartSessionButton } from "@/components/academy/StartSessionButton";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import { getSubject } from "@/lib/academy/sessionService";
import { ACADEMY_CONFIG } from "@/lib/academy/config";

export const dynamic = "force-dynamic";

const LEVEL_LABEL = { O_LEVEL: "O Level", A_LEVEL: "A Level" } as const;

export default async function AcademySubjectPage({ params }: { params: Promise<{ subjectId: string }> }) {
  const student = await getStudentSession();
  if (!student) return null;
  const { subjectId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(subjectId)) notFound();
  const preview = !!(await getAdminSession());
  const subject = await getSubject(subjectId, preview);
  if (!subject) notFound();

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-16 pt-6">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/academy" className="text-sm text-ink-dim">
            ← All subjects
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-ink">{subject.name}</h1>
          <p className="text-sm text-ink-dim">{LEVEL_LABEL[subject.level]}</p>

          <GlassPanel className="mt-6 p-5">
            <p className="font-semibold text-ink">Practice session</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-dim">
              {ACADEMY_CONFIG.session.size} questions, instant correction after each one. Free
              accounts get {ACADEMY_CONFIG.free.questionsPerSubject} questions per subject.
            </p>
            <StartSessionButton subjectId={subject.id} />
          </GlassPanel>
        </div>
      </main>
    </>
  );
}
