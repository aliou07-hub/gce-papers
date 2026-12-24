import "server-only";
import { supabaseAdmin } from "./supabase/server";
import type { DbDocument, DbPurchase } from "./types";

/**
 * Same question as userCanAccessDocument for a whole page of documents, with
 * one database read instead of one per document.
 */
export async function getAccessChecker(userId: string): Promise<(document: DbDocument) => boolean> {
  const { data } = await supabaseAdmin()
    .from("purchases")
    .select("document_id, second_document_id, bundle_level, bundle_year")
    .eq("user_id", userId)
    .eq("payment_status", "confirmed");
  const owned = (data ?? []) as Pick<DbPurchase, "document_id" | "second_document_id" | "bundle_level" | "bundle_year">[];
  return (d) =>
    owned.some(
      (p) => p.document_id === d.id || p.second_document_id === d.id || (p.bundle_level === d.level && p.bundle_year === d.year)
    );
}

/** Whether `userId` has confirmed, unlocked access to `document`. */
export async function userCanAccessDocument(
  userId: string,
  document: DbDocument
): Promise<boolean> {
  const supabase = supabaseAdmin();
  const { data } = await supabase
    .from("purchases")
    .select("*")
    .eq("user_id", userId)
    .eq("payment_status", "confirmed")
    .or(
      `document_id.eq.${document.id},second_document_id.eq.${document.id},and(bundle_level.eq.${document.level},bundle_year.eq.${document.year})`
    );

  return ((data as DbPurchase[] | null) ?? []).length > 0;
}
