import "server-only";
import { createHash } from "crypto";
import { supabaseAdmin } from "./supabase/server";

/**
 * In-memory sliding-window limiter, one count per server. Fast guard for
 * actions of a signed-in student. For passwords and sign-ups, where every
 * server must share the same count, use checkSharedRateLimit.
 */
const attempts = new Map<string, number[]>();

function prune(key: string, windowMs: number, now: number) {
  const timestamps = attempts.get(key);
  if (!timestamps) return [];
  const fresh = timestamps.filter((t) => now - t < windowMs);
  if (fresh.length) attempts.set(key, fresh);
  else attempts.delete(key);
  return fresh;
}

/** Returns true (and records the attempt) if under the limit; false if the caller should be blocked. */
export function checkRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const fresh = prune(key, windowMs, now);
  if (fresh.length >= max) return false;
  fresh.push(now);
  attempts.set(key, fresh);
  return true;
}

/**
 * Same question, counted in the database for all servers together. If the
 * database cannot answer, the local count still applies.
 */
export async function checkSharedRateLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  if (!checkRateLimit(key, max, windowMs)) return false;
  const { data, error } = await supabaseAdmin().rpc("hit_rate_limit", {
    p_key: createHash("sha256").update(key).digest("hex"),
    p_max: max,
    p_window_seconds: Math.round(windowMs / 1000),
  });
  if (error) {
    console.error("[rate limit] shared count unavailable:", error.message);
    return true;
  }
  return data === true;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

/** Password tries on one account, login and signup together. */
export function allowPasswordTry(phone: string): Promise<boolean> {
  return checkSharedRateLimit(`login:acct:${phone}`, 10, 10 * 60 * 1000);
}
