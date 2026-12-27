import "server-only";
import { LEVEL_LABEL } from "./level";
import { splitPaperLabel } from "./paperLabel";
import { supabaseAdmin } from "./supabase/server";
import type { DbDocument, DbPurchase, GceLevel } from "./types";

export interface OwnedPaper {
  id: string;
  level: GceLevel;
  title: string;
  boughtAt: string;
  amountFcfa: number;
  links: { href: string; label: string }[];
}

/** Everything the student has paid for, newest first, ready to open. */
export async function getOwnedPapers(userId: string): Promise<OwnedPaper[]> {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("purchases")
    .select("*")
    .eq("user_id", userId)
    .eq("payment_status", "confirmed")
    .order("created_at", { ascending: false });
  // Show an error page rather than "you bought nothing" to someone who paid.
  if (error) throw new Error(`read purchases failed: ${error.message}`);
  const purchases = (data ?? []) as DbPurchase[];

  const ids = [...new Set(purchases.flatMap((p) => [p.document_id, p.second_document_id]).filter((id) => id !== null))];
  const docsRes = ids.length ? await db.from("documents").select("*").in("id", ids) : { data: [], error: null };
  if (docsRes.error) throw new Error(`read documents failed: ${docsRes.error.message}`);
  const docById = new Map(((docsRes.data ?? []) as DbDocument[]).map((d) => [d.id, d]));

  return purchases.flatMap((p): OwnedPaper[] => {
    const base = { id: p.id, boughtAt: p.created_at, amountFcfa: p.amount_paid_fcfa };
    if (p.bundle_level) {
      return [
        {
          ...base,
          level: p.bundle_level,
          title: `${LEVEL_LABEL[p.bundle_level]} ${p.bundle_year} — All subjects`,
          links: [{ href: `/level/${p.bundle_level}/year/${p.bundle_year}`, label: "Open the papers" }],
        },
      ];
    }
    const docs = [p.document_id, p.second_document_id].map((id) => (id ? docById.get(id) : undefined)).filter((d) => !!d);
    if (docs.length === 0) return [];
    const { subject, paper } = splitPaperLabel(p.subject ?? docs[0].subject);
    return [
      {
        ...base,
        level: docs[0].level,
        title: `${paper ? `${subject}, ${paper}` : subject} ${docs[0].year}`,
        links: docs.map((d) => ({ href: `/viewer/${d.id}`, label: d.type === "QUESTIONS" ? "Questions" : "Marking scheme" })),
      },
    ];
  });
}
