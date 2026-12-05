import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { RoleKey } from "./rbac";

export const SESSION_COOKIE = "nx_session";
export const IDLE_SECONDS = 14 * 24 * 60 * 60;  // signed out only after 14 days without opening the portal (every request renews it)
export const ABSOLUTE_SECONDS = 30 * 24 * 60 * 60; // the cookie lasts 30 days from the last visit

export type SessionUser = { uid: string; name: string; email: string; roles: RoleKey[]; onboarded: boolean };
type Payload = SessionUser & { seen: number };

const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || "dev-only-secret-change-me");

export async function signSession(u: SessionUser, seen = Math.floor(Date.now() / 1000)) {
  return new SignJWT({ ...u, seen }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${ABSOLUTE_SECONDS}s`).sign(key());
}

export async function verifySession(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    const p = payload as unknown as Payload;
    if (Math.floor(Date.now() / 1000) - p.seen > IDLE_SECONDS) return null;
    return { uid: p.uid, name: p.name, email: p.email, roles: p.roles, onboarded: p.onboarded };
  } catch {
    return null;
  }
}

export const cookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: ABSOLUTE_SECONDS };

/** The signed-in user of this request (server components and route handlers). */
export async function getSession(): Promise<SessionUser | null> {
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value);
}
