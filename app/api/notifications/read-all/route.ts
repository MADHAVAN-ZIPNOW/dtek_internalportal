import { route } from "@/lib/api";
import { db } from "@/lib/db";

export const POST = route({}, async ({ user }) => {
  const r = await db.notification.updateMany({ where: { userId: user.uid, read: false }, data: { read: true } });
  return { ok: true, updated: r.count };
});
