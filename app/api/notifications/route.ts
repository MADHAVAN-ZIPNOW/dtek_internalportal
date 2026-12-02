import { route, paging } from "@/lib/api";
import { db } from "@/lib/db";

export const GET = route({}, async ({ user, query }) => {
  const { take, skip } = paging(query, 100);
  const where = { userId: user.uid, ...(query.get("unread") === "true" || query.get("unread") === "1" ? { read: false } : {}) };
  const [items, total, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take, skip }),
    db.notification.count({ where }),
    db.notification.count({ where: { userId: user.uid, read: false } }),
  ]);
  return { items, unread, total };
});
