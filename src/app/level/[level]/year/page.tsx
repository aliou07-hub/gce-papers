import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app/AppHeader";
import { ProgressTrail } from "@/components/app/ProgressTrail";
import { getSoldYears } from "@/lib/subjects";
import type { GceLevel } from "@/lib/types";
import { YEAR_PRICE_FCFA } from "@/lib/yearPack";

export const metadata = { title: "Choose a year — GCE Papers" };

const LEVEL_LABEL: Record<GceLevel, string> = { O_LEVEL: "O Level", A_LEVEL: "A Level" };

// Same page for everyone: prepared in advance.
export const generateStaticParams = () => [{ level: "O_LEVEL" }, { level: "A_LEVEL" }];

export default async function YearPage({
  params,
}: {
  params: Promise<{ level: string }>;
}) {
  const { level } = await params;
  if (level !== "O_LEVEL" && level !== "A_LEVEL") notFound();
  const years = await getSoldYears(level);

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-16 pt-6">
        <div className="mx-auto w-full max-w-sm">
          <ProgressTrail current={1} />
          <h1 className="mt-5 text-2xl font-bold text-ink">
            {LEVEL_LABEL[level]} — which year?
          </h1>
          <p className="mt-1 text-sm text-ink-dim">Every subject of a year for {YEAR_PRICE_FCFA} FCFA.</p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            {years.map((year) => (
              <Link
                key={year}
                href={`/level/${level}/year/${year}`}
                className="glass glass-tilt flex flex-col items-start p-5"
              >
                <span className="text-2xl font-bold text-ink">{year}</span>
                <span className="mt-1 text-xs text-ink-faint">GCE session</span>
              </Link>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
