import Link from "next/link";
import { AppHeader } from "@/components/app/AppHeader";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { Button } from "@/components/ui/Button";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import { listSubjects } from "@/lib/academy/sessionService";

export const dynamic = "force-dynamic";
export const metadata = { title: "Academy — GCE Papers" };

const LEVEL_LABEL = { O_LEVEL: "O Level", A_LEVEL: "A Level" } as const;

export default async function AcademyHome() {
  const student = await getStudentSession();
  if (!student) return null; // middleware guards this route
  const preview = !!(await getAdminSession());
  const subjects = await listSubjects(preview);

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-16 pt-6">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-2xl font-bold text-ink">Academy</h1>
          <p className="mt-1 text-sm text-ink-dim">
            Short practice sessions with instant correction. Pick a subject.
          </p>

          {subjects.length === 0 && (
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

          <div className="mt-6 flex flex-col gap-3">
            {subjects.map((s) => (
              <Link key={s.id} href={`/academy/subjects/${s.id}`}>
                <GlassPanel className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-lg font-bold text-ink">{s.name}</p>
                    <p className="text-sm text-ink-dim">{LEVEL_LABEL[s.level]}</p>
                  </div>
                  {!s.is_published && (
                    <span className="rounded-full bg-accent-b/10 px-2.5 py-1 text-xs font-semibold text-accent-b">
                      Hidden · admin preview
                    </span>
                  )}
                </GlassPanel>
              </Link>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
