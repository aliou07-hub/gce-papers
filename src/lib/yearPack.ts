import type { DbDocument, DbPurchase, GceLevel } from "./types";

/** The only thing sold in the paper shop: every question paper of one level and one year. */
export const YEAR_PRICE_FCFA = 500;

/** A year with fewer question papers is hidden and cannot be bought. It appears by itself once enough are added. */
export const MIN_PAPERS_PER_YEAR = 5;

/**
 * Marking schemes left the shop on this date. Those bought before stay open
 * for the student who paid for them; a year bought since contains none.
 */
const SCHEMES_SOLD_UNTIL = Date.parse("2026-12-27T00:00:00Z");

export type PaidItem = Pick<DbPurchase, "document_id" | "second_document_id" | "bundle_level" | "bundle_year" | "created_at">;

/** Whether a confirmed purchase opens this document. */
export function purchaseOpens(p: PaidItem, d: Pick<DbDocument, "id" | "level" | "year" | "type">): boolean {
  if (p.document_id === d.id || p.second_document_id === d.id) return true;
  if (p.bundle_level !== d.level || p.bundle_year !== d.year) return false;
  return d.type === "QUESTIONS" || Date.parse(p.created_at) < SCHEMES_SOLD_UNTIL;
}

/** Years with enough question papers to be sold, newest first. */
export function sellableYears(docs: Pick<DbDocument, "level" | "year" | "type">[], level: GceLevel): number[] {
  const count = new Map<number, number>();
  for (const d of docs) if (d.level === level && d.type === "QUESTIONS") count.set(d.year, (count.get(d.year) ?? 0) + 1);
  return [...count].filter(([, n]) => n >= MIN_PAPERS_PER_YEAR).map(([year]) => year).sort((a, b) => b - a);
}
