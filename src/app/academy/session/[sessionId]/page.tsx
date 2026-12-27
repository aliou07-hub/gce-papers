import { notFound, redirect } from "next/navigation";
import { getStudentSession } from "@/lib/auth/session";
import { getSessionView } from "@/lib/academy/sessionService";
import { Presence } from "@/components/app/Presence";
import { SessionPlayer } from "@/components/academy/SessionPlayer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Practice — GCE Papers" };

export default async function AcademySessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const student = await getStudentSession();
  if (!student) redirect("/signed-out");
  const { sessionId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) notFound();
  const view = await getSessionView(student.sub, sessionId, new Date());
  if (!view) notFound();
  if (view.locked) redirect(`/academy/subjects/${view.subjectId}`);
  return (
    <>
      <Presence />
      <SessionPlayer view={view} />
    </>
  );
}
