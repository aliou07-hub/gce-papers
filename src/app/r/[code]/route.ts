import { NextResponse } from "next/server";
import { REFERRAL_CODE, REFERRAL_COOKIE } from "@/lib/referralLink";

/** Invitation link: remembers who invited, then opens the sign-up page. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const response = NextResponse.redirect(new URL("/signup", request.url));
  if (REFERRAL_CODE.test(code)) {
    response.cookies.set(REFERRAL_COOKIE, code, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return response;
}
