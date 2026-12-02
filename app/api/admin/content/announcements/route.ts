import { route } from "@/lib/api";
import { adminAnnouncements, announcementInput, createAnnouncement } from "@/server/services/content";

export const GET = route({ need: "content.manage" }, async () => ({ items: await adminAnnouncements() }));
export const POST = route({ need: "content.manage", body: announcementInput }, async ({ user, body }) => createAnnouncement(user, body));
