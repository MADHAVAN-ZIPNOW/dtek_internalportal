import { z } from "zod";
import { route } from "@/lib/api";
import { db } from "@/lib/db";

const schema = z.object({ email: z.boolean(), inApp: z.boolean(), approvals: z.boolean(), announcements: z.boolean() });
const DEFAULTS = { email: true, inApp: true, approvals: true, announcements: true };

export const GET = route({}, async ({ user }) => {
  const u = await db.user.findUnique({ where: { id: user.uid }, select: { notificationPrefs: true } });
  return { ...DEFAULTS, ...((u?.notificationPrefs ?? {}) as object) };
});
export const PUT = route({ body: schema }, async ({ user, body }) => {
  await db.user.update({ where: { id: user.uid }, data: { notificationPrefs: body } });
  return body;
});
