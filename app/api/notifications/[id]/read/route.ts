import { route, notFound } from "@/lib/api";
import { db } from "@/lib/db";

export const POST = route<unknown, { id: string }>({}, async ({ user, params }) => {
  const r = await db.notification.updateMany({ where: { id: params.id, userId: user.uid }, data: { read: true } });
  if (!r.count) throw notFound("Notification not found.");
  return { ok: true };
});
