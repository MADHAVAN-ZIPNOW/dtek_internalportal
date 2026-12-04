import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, signSession, verifySession, cookieOptions } from "@/lib/session";
import { can, permissionForPath } from "@/lib/rbac";

const PUBLIC = ["/login", "/forgot-password", "/reset-password", "/api/auth", "/api/devices", "/api/public", "/iclock", "/_next", "/favicon"];

/** Runs before every page and API call: requires a session, enforces role access to routes, and keeps an active session alive (idle timeout). */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/")) || pathname.includes(".")) return NextResponse.next();

  const user = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!user) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (!user.onboarded && pathname !== "/welcome" && !pathname.startsWith("/api/")) return NextResponse.redirect(new URL("/welcome", req.url));

  const need = permissionForPath(pathname);
  if (need && !can(user.roles, need)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "You do not have access to this." }, { status: 403 });
    return NextResponse.redirect(new URL("/403", req.url));
  }
  const res = NextResponse.next();
  res.cookies.set(SESSION_COOKIE, await signSession(user), cookieOptions);   // every request renews the idle timer
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
