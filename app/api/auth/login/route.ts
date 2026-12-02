import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { cookieOptions, SESSION_COOKIE, signSession } from "@/lib/session";
import type { RoleKey } from "@/lib/rbac";
import { audit } from "@/lib/api";

const schema = z.object({ email: z.string().email("Enter a valid work email."), password: z.string().min(1, "Enter your password.") });
const attempts = new Map<string, { n: number; until: number }>();   // simple brute-force brake (per e-mail, in memory)

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check your details." }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  const a = attempts.get(email);
  if (a && a.until > Date.now()) return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });

  const user = await db.user.findUnique({ where: { email }, include: { roles: { include: { role: true } } } });
  const ok = user && user.status !== "INACTIVE" && (await bcrypt.compare(parsed.data.password, user.passwordHash));
  if (!ok || !user) {
    const n = (a?.n ?? 0) + 1;
    attempts.set(email, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
    return NextResponse.json({ error: "That email and password do not match." }, { status: 401 });
  }
  attempts.delete(email);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const roles = user.roles.map((r) => r.role.key as RoleKey);
  const token = await signSession({ uid: user.id, name: user.name, email: user.email, roles, onboarded: user.onboarded });
  await audit({ uid: user.id, name: user.name, email: user.email, roles, onboarded: true }, "login", "User", user.id);
  const res = NextResponse.json({ ok: true, next: user.onboarded ? "/dashboard" : "/welcome" });
  res.cookies.set(SESSION_COOKIE, token, cookieOptions);
  return res;
}
