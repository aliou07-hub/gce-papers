import { NextResponse } from "next/server";
import { clearStudentSession, getStudentSession } from "@/lib/auth/session";

/**
 * Pages send here a phone whose session is no longer accepted (password
 * changed, account deleted). Its cookie is removed so that it can log in again.
 * A link to this page does nothing to a student who is properly signed in.
 */
export async function GET(request: Request) {
  if (await getStudentSession()) return NextResponse.redirect(new URL("/space", request.url));
  await clearStudentSession();
  return NextResponse.redirect(new URL("/login", request.url));
}
