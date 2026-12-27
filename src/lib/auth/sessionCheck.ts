import "server-only";
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/server";

/** How long an answer is remembered, so that this costs one small read a minute per student, not one per page. */
const REMEMBER_MS = 60_000;
const MAX_REMEMBERED = 5000;

/** `mark` is null when the account no longer exists. */
const known = new Map<string, { at: number; mark: string | null }>();

/** Changes with the password and says nothing about it: put in the session when signing in. */
export const passwordMark = (passwordHash: string) =>
  createHash("sha256").update(`session:${passwordHash}`).digest("hex").slice(0, 16);

/**
 * False when the account was deleted, or when its password was changed after
 * this phone signed in: whoever knew the old password loses the papers too.
 * Sessions opened before this check existed have no mark and stay valid.
 */
export async function isSessionCurrent(userId: string, mark: string | undefined): Promise<boolean> {
  const matches = (current: string | null) => current !== null && (mark === undefined || mark === current);
  const seen = known.get(userId);
  // Only a "yes" is remembered: right after a new password, the new session must not wait.
  if (seen && Date.now() - seen.at < REMEMBER_MS && matches(seen.mark)) return true;

  const { data, error } = await supabaseAdmin().from("users").select("password_hash").eq("id", userId).maybeSingle();
  if (error) {
    // The session itself is genuine: a database hiccup must not sign everyone out.
    console.error("[session] check unavailable:", error.message);
    return true;
  }
  const current = data ? passwordMark(data.password_hash) : null;
  if (known.size >= MAX_REMEMBERED) known.clear();
  known.set(userId, { at: Date.now(), mark: current });
  return matches(current);
}
