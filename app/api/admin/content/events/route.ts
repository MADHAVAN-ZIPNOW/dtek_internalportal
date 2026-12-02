import { route } from "@/lib/api";
import { adminEvents, createEvent, eventInput } from "@/server/services/content";

export const GET = route({ need: "content.manage" }, async () => ({ items: await adminEvents() }));
export const POST = route({ need: "content.manage", body: eventInput }, async ({ user, body }) => createEvent(user, body));
