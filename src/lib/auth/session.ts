import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { isSessionCurrent, passwordMark } from "./sessionCheck";
import type { SessionAdmin, SessionUser } from "../types";

const STUDENT_COOKIE = "kaolo_session";
const ADMIN_COOKIE = "kaolo_admin_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 days — "stay signed in"
// The token itself expires too: a copied admin cookie is useless after 12 hours.
const ADMIN_MAX_AGE_SECONDS = 60 * 60 * 12;

function secretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET is not set in .env.local");
  }
  return new TextEncoder().encode(secret);
}

async function sign(payload: Record<string, unknown>, maxAgeSeconds: number): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSeconds}s`)
    .sign(secretKey());
}

async function verify<T>(token: string): Promise<T | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload as T;
  } catch {
    return null;
  }
}

export async function createStudentSession(user: { id: string; phone_number: string; password_hash: string }) {
  const token = await sign({ sub: user.id, phone: user.phone_number, role: "student", pw: passwordMark(user.password_hash) }, MAX_AGE_SECONDS);
  const store = await cookies();
  store.set(STUDENT_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function getStudentSession(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(STUDENT_COOKIE)?.value;
  if (!token) return null;
  const payload = await verify<SessionUser & { role?: string; pw?: string }>(token);
  // A token is only valid in the cookie it was made for.
  if (payload?.role !== "student") return null;
  return (await isSessionCurrent(payload.sub, payload.pw)) ? payload : null;
}

export async function clearStudentSession() {
  const store = await cookies();
  store.delete(STUDENT_COOKIE);
}

export async function createAdminSession(admin: { id: string; username: string }) {
  const token = await sign({ sub: admin.id, username: admin.username, role: "admin" }, ADMIN_MAX_AGE_SECONDS);
  const store = await cookies();
  store.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_MAX_AGE_SECONDS,
  });
}

export async function getAdminSession(): Promise<SessionAdmin | null> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  const payload = await verify<SessionAdmin & { role?: string }>(token);
  // Without this, a student could paste their own (validly signed) student
  // token into the admin cookie and be treated as an admin.
  return payload?.role === "admin" ? payload : null;
}

export async function clearAdminSession() {
  const store = await cookies();
  store.delete(ADMIN_COOKIE);
}
