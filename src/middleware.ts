import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safeNext";

const STUDENT_COOKIE = "kaolo_session";
const ADMIN_COOKIE = "kaolo_admin_session";

function secretKey() {
  return new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
}

async function isValid(token: string | undefined, role: "student" | "admin"): Promise<boolean> {
  if (!token || !process.env.SESSION_SECRET) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload.role === role;
  } catch {
    return false;
  }
}

const STUDENT_PROTECTED = ["/level", "/purchases", "/viewer", "/checkout", "/pay", "/academy", "/space", "/invite"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Already signed in: no need for the public home page or the login form.
  if (pathname === "/" || pathname === "/start" || pathname === "/login" || pathname === "/signup") {
    if (!(await isValid(request.cookies.get(STUDENT_COOKIE)?.value, "student"))) return NextResponse.next();
    return NextResponse.redirect(new URL(safeNext(request.nextUrl.searchParams.get("next")), request.url));
  }

  if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
    const token = request.cookies.get(ADMIN_COOKIE)?.value;
    if (!(await isValid(token, "admin"))) {
      return NextResponse.redirect(new URL("/admin/login", request.url));
    }
    return NextResponse.next();
  }

  if (STUDENT_PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const token = request.cookies.get(STUDENT_COOKIE)?.value;
    if (!(await isValid(token, "student"))) {
      const startUrl = new URL("/start", request.url);
      startUrl.searchParams.set("next", pathname + request.nextUrl.search);
      return NextResponse.redirect(startUrl);
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/start", "/login", "/signup", "/level/:path*", "/purchases/:path*", "/viewer/:path*", "/checkout/:path*", "/pay/:path*", "/academy/:path*", "/space/:path*", "/invite/:path*", "/admin/:path*"],
};
