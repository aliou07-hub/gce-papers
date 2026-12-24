import "server-only";
import { NextResponse } from "next/server";
import { safeNext } from "../safeNext";

/**
 * Login and signup are answered in two ways:
 * - to the page's script: JSON;
 * - to the plain HTML form, sent when the student taps the button before the
 *   script has arrived (slow network): a redirect, so logging in still works.
 */
export async function readAuthRequest(request: Request) {
  const isForm = (request.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded");
  if (!isForm) {
    return {
      body: await request.json().catch(() => null),
      reply: (status: number, error?: string) => NextResponse.json(error ? { error } : { ok: true }, { status }),
    };
  }

  // The page the form was on, e.g. /login?next=/academy (same site only).
  const host = request.headers.get("host");
  const from = [request.headers.get("referer")].flatMap((r) => (r && URL.canParse(r) ? [new URL(r)] : []))[0];
  // A form on another site must not be able to sign someone in here.
  const origin = request.headers.get("origin");
  const sameSite = Boolean(origin && URL.canParse(origin) && new URL(origin).host === host);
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
