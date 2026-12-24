import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase client using the service-role key. Bypasses RLS by
 * design: all access control happens in our own API routes (session cookie
 * checks), never in the browser. Never import this from a client component.
 */
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local"
    );
  }

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      // While rendering a page, Next.js answers a repeated identical GET with
      // the first result. We read, confirm a payment, then read again: the
      // second read must see the change. Passing a signal turns that off.
      fetch: (input, init) =>
        fetch(input, { ...init, cache: "no-store", signal: init?.signal ?? new AbortController().signal }),
    },
  });
}
