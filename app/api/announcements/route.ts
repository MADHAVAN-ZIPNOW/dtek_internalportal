import { route, paging } from "@/lib/api";
import { liveAnnouncements } from "@/server/services/content";

/** Live announcements for the caller (audience, department, publish and expiry rules applied). ?featured=1 is the dashboard carousel. */
export const GET = route({}, async ({ user, query }) => {
  const featured = query.get("featured") === "1";
  const { take, skip, page, size } = paging(query, 50);
  const { rows, total } = await liveAnnouncements(user, { featured, q: query.get("q")?.trim() || undefined, take: featured ? Math.min(10, Number(query.get("limit")) || 10) : take, skip: featured ? 0 : skip });
  const items = rows.map((a) => ({ id: a.id, title: a.title, body: a.body, imageUrl: a.imageUrl, pinned: a.pinned, featured: a.featured, publishAt: a.publishAt, author: a.author, attachments: a.attachments, expiresAt: a.expiresAt }));
  return featured ? { items } : { items, total, page, size };
});
