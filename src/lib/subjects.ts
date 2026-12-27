import "server-only";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "./supabase/server";
import type { DbDocument, GceLevel, SubjectOffering } from "./types";
import { sellableYears } from "./yearPack";
import { splitPaperLabel } from "./paperLabel";

export { splitPaperLabel, joinPaperLabel } from "./paperLabel";

export async function getSubjectOfferings(
  level: GceLevel,
  year: number
): Promise<SubjectOffering[]> {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .eq("level", level)
    .eq("year", year)
    .order("subject", { ascending: true });

  if (error || !data) return [];

  const bySubject = new Map<string, Map<string, { questions?: DbDocument; markingScheme?: DbDocument }>>();

  for (const doc of data as DbDocument[]) {
    const { subject, paper } = splitPaperLabel(doc.subject);
    const paperKey = paper ?? "";
    if (!bySubject.has(subject)) bySubject.set(subject, new Map());
    const papers = bySubject.get(subject)!;
    const entry = papers.get(paperKey) ?? {};
    if (doc.type === "QUESTIONS") entry.questions = doc;
    else entry.markingScheme = doc;
    papers.set(paperKey, entry);
  }

  return Array.from(bySubject.entries()).map(([subject, papers]) => ({
    subject,
    papers: Array.from(papers.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, docs]) => ({ label: label || null, ...docs })),
  }));
}

async function readDocumentList() {
  const { data, error } = await supabaseAdmin().from("documents").select("level, year, type").limit(5000);
  if (error) throw new Error(`read document list failed: ${error.message}`);
  return data as Pick<DbDocument, "level" | "year" | "type">[];
}

/** Years shown to students. A new document is taken into account within ten minutes. */
export const getSoldYears = unstable_cache(
  async (level: GceLevel) => sellableYears(await readDocumentList(), level),
  ["sold-years"],
  { revalidate: 600 }
);

/** Asked again at the moment of paying, without the cache. */
export async function isYearSold(level: GceLevel, year: number): Promise<boolean> {
  return sellableYears(await readDocumentList(), level).includes(year);
}
