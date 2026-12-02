import { NextResponse } from "next/server";
import { z } from "zod";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";

const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || "dev-only-secret-change-me");

/** Step 1: asks for a reset link. The answer is always the same, so nobody can find out which e-mails exist. In production the link is e-mailed; in this prototype it is printed in the server log (and shown on screen when SHOW_RESET_LINK=1). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (body.token) {                                                       // step 2: set the new password
    const p = z.object({ token: z.string(), password: z.string().min(8, "Use at least 8 characters.").regex(/[0-9]/, "Add a number.").regex(/[A-Za-z]/, "Add a letter.") }).safeParse(body);
    if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Check the password." }, { status: 400 });
    try {
      const { payload } = await jwtVerify(p.data.token, key());
      if (payload.purpose !== "reset" || typeof payload.sub !== "string") throw new Error("bad");
      await db.user.update({ where: { id: payload.sub }, data: { passwordHash: await bcrypt.hash(p.data.password, 10) } });
      return NextResponse.json({ ok: true });
    } catch {
      return NextResponse.json({ error: "This reset link has expired. Ask for a new one." }, { status: 400 });
    }
  }
  const email = z.string().email().safeParse(body.email);
  let link = "";
  if (email.success) {
    const user = await db.user.findUnique({ where: { email: email.data.toLowerCase() } });
    if (user) {
      const token = await new SignJWT({ purpose: "reset" }).setProtectedHeader({ alg: "HS256" }).setSubject(user.id).setExpirationTime("30m").sign(key());
      link = `${process.env.APP_URL ?? ""}/reset-password?token=${token}`;
      console.log(`[email placeholder] password reset for ${user.email}: ${link}`);
    }
  }
  return NextResponse.json({ ok: true, ...(process.env.SHOW_RESET_LINK === "1" && link ? { link } : {}) });
}
