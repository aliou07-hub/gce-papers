import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/app/AppHeader";
import { ProgressTrail } from "@/components/app/ProgressTrail";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { Button } from "@/components/ui/Button";
import { getSoldYears, getSubjectOfferings } from "@/lib/subjects";
import { YEAR_PRICE_FCFA } from "@/lib/yearPack";
import { getStudentSession } from "@/lib/auth/session";
import { getAccess } from "@/lib/access";
import { reconcileUserPurchases } from "@/lib/payment/reconcile";
import type { DbDocument, GceLevel } from "@/lib/types";

const LEVEL_LABEL: Record<GceLevel, string> = { O_LEVEL: "O Level", A_LEVEL: "A Level" };

export default async function SubjectsPage({
  params,
}: {
  params: Promise<{ level: string; year: string }>;
}) {
  const { level, year: yearParam } = await params;
  if (level !== "O_LEVEL" && level !== "A_LEVEL") notFound();
  const year = Number(yearParam);
  if (!Number.isInteger(year)) notFound();

  const session = await getStudentSession();
  if (!session) redirect("/signed-out");
  // A payment whose confirmation got lost is delivered here, before showing a price again.
  await reconcileUserPurchases(session.sub);
  const [offerings, access, years] = await Promise.all([
    getSubjectOfferings(level, year),
    getAccess(session.sub),
    getSoldYears(level),
  ]);
  const opens = (d?: DbDocument) => !!d && access.opens(d);
  const owned = access.hasYear(level, year);
  const sold = years.includes(year);

  // Marking schemes are no longer sold: only a student who bought one still sees it.
  const subjects = offerings
    .map((o) => ({ ...o, papers: o.papers.filter((p) => (p.questions && (sold || opens(p.questions))) || opens(p.markingScheme)) }))
    .filter((o) => o.papers.length > 0);
  const paperCount = offerings.flatMap((o) => o.papers).filter((p) => p.questions).length;
  const subjectCount = offerings.filter((o) => o.papers.some((p) => p.questions)).length;

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-24 pt-6">
        <div className="mx-auto w-full max-w-sm">
          <ProgressTrail current={2} />
          <h1 className="mt-5 text-2xl font-bold text-ink">
            {LEVEL_LABEL[level]} {year}
          </h1>
          <p className="mt-1 text-sm text-ink-dim">
            {owned
              ? "All these papers are yours. Tap one to open it."
              : sold
                ? "Look at the first page of any paper, then open them all."
                : "The papers of this year are not ready yet."}
          </p>

          {sold && !owned && (
            <GlassPanel className="glass-mint mt-5 p-5">
              <p className="text-lg font-bold text-ink">
                {paperCount} papers, {subjectCount} subjects
              </p>
              <p className="mt-0.5 text-sm text-ink-dim">You pay once and keep them.</p>
              <Link href={`/checkout?type=bundle&level=${level}&year=${year}`} className="mt-4 block">
                <Button className="w-full py-3.5 text-base">Open the whole year · {YEAR_PRICE_FCFA} FCFA</Button>
              </Link>
            </GlassPanel>
          )}

          <div className="mt-5 flex flex-col gap-3">
            {subjects.map((offering) => (
              <GlassPanel key={offering.subject} className="p-4">
                <p className="font-semibold text-ink">{offering.subject}</p>
                <div className="mt-3 flex flex-col gap-2.5">
                  {offering.papers.map((paper) => (
                    <div key={paper.label ?? ""}>
                      {paper.label && <p className="mb-1.5 text-xs font-medium text-ink-faint">{paper.label}</p>}
                      <div className="flex flex-wrap gap-2">
                        {paper.questions && (sold || opens(paper.questions)) && (
                          <Link href={`/viewer/${paper.questions.id}`} className="flex-1">
                            <Button
                              variant={!opens(paper.questions) ? "ghost" : level === "O_LEVEL" ? "o-level" : "a-level"}
                              className="w-full text-[13px]"
                            >
                              {opens(paper.questions) ? "Open the paper" : "See the first page"}
                            </Button>
                          </Link>
                        )}
                        {opens(paper.markingScheme) && (
                          <Link href={`/viewer/${paper.markingScheme!.id}`} className="flex-1">
                            <Button variant="ghost" className="w-full text-[13px]">
                              Open marking scheme
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </GlassPanel>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
