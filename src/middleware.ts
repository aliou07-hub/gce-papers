import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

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
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/level/:path*", "/purchases/:path*", "/viewer/:path*", "/checkout/:path*", "/pay/:path*", "/academy/:path*", "/space/:path*", "/invite/:path*", "/admin/:path*"],
};
