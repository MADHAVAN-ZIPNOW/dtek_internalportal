import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { cookieOptions, SESSION_COOKIE, signSession } from "@/lib/session";

const schema = z.object({
  phone: z.string().trim().regex(/^[+0-9 ()-]{7,20}$/, "Enter a valid phone number."),
  bio: z.string().trim().max(300, "Keep it under 300 characters.").default(""),
  emergencyContact: z.string().trim().min(3, "Add an emergency contact (name and number).").max(120),
  showPhone: z.boolean().default(false),
});

/** First-time profile setup: saves the details, marks the person as onboarded and renews the session. */
export const POST = route({ body: schema }, async ({ user, body }) => {
  await db.employeeProfile.update({ where: { userId: user.uid }, data: { phone: body.phone, bio: body.bio, emergencyContact: body.emergencyContact, showPhone: body.showPhone } });
  await db.user.update({ where: { id: user.uid }, data: { onboarded: true } });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await signSession({ ...user, onboarded: true }), cookieOptions);
  return res;
});
