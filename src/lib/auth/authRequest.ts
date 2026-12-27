import "server-only";
import { NextResponse } from "next/server";
import { safeNext } from "../safeNext";

/** Browsers always say which site a POST comes from, and a page cannot change it. */
export function isSameSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  return Boolean(origin && URL.canParse(origin) && new URL(origin).host === request.headers.get("host"));
}

/**
 * Login and signup are answered in two ways:
 * - to the page's script: JSON;
 * - to the plain HTML form, sent when the student taps the button before the
 *   script has arrived (slow network): a redirect, so logging in still works.
 */
export async function readAuthRequest(request: Request) {
  // Without this, a page elsewhere could quietly sign a student in to someone
  // else's account, and what they then pay for would go to that account.
  const sameSite = isSameSite(request);
  const isForm = (request.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded");
  if (!isForm) {
    return {
      body: sameSite ? await request.json().catch(() => null) : null,
      reply: (status: number, error?: string) => NextResponse.json(error ? { error } : { ok: true }, { status }),
    };
  }

  // The page the form was on, e.g. /login?next=/academy (same site only).
  const host = request.headers.get("host");
  const from = [request.headers.get("referer")].flatMap((r) => (r && URL.canParse(r) ? [new URL(r)] : []))[0];
  const next = from?.host === host ? safeNext(from.searchParams.get("next")) : "/space";
  const page = new URL(request.url).pathname.endsWith("/signup") ? "/signup" : "/login";

  return {
    body: sameSite ? Object.fromEntries(await request.formData()) : null,
    // Only the status goes in the address: never a text someone could write there.
    reply: (status: number, error?: string) => {
      const location = error ? `${page}?${new URLSearchParams({ next, error: String(status) })}` : next;
      return new NextResponse(null, { status: 303, headers: { Location: location } });
    },
  };
}
