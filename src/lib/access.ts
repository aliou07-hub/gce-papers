import "server-only";
import { supabaseAdmin } from "./supabase/server";
import type { DbDocument, GceLevel } from "./types";
import { purchaseOpens, type PaidItem } from "./yearPack";

async function paidItems(userId: string): Promise<PaidItem[]> {
  const { data, error } = await supabaseAdmin()
    .from("purchases")
    .select("document_id, second_document_id, bundle_level, bundle_year, created_at")
    .eq("user_id", userId)
    .eq("payment_status", "confirmed");
  // Show an error rather than ask someone who paid to pay again.
  if (error) throw new Error(`read purchases failed: ${error.message}`);
  return data as PaidItem[];
}

/** What the student has paid for, read once for a whole page of documents. */
export async function getAccess(userId: string) {
  const items = await paidItems(userId);
  return {
    opens: (document: DbDocument) => items.some((p) => purchaseOpens(p, document)),
    hasYear: (level: GceLevel, year: number) => items.some((p) => p.bundle_level === level && p.bundle_year === year),
  };
}

/** Whether `userId` has confirmed, unlocked access to `document`. */
export async function userCanAccessDocument(userId: string, document: DbDocument): Promise<boolean> {
  return (await getAccess(userId)).opens(document);
}
