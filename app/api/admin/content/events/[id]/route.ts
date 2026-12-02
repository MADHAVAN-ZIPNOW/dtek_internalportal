import { route } from "@/lib/api";
import { deleteEvent, eventInput, updateEvent } from "@/server/services/content";

type P = { id: string };
export const PUT = route<import("zod").infer<typeof eventInput>, P>({ need: "content.manage", body: eventInput }, async ({ user, params, body }) => updateEvent(user, params.id, body));
export const DELETE = route<unknown, P>({ need: "content.manage" }, async ({ user, params }) => { await deleteEvent(user, params.id); return { ok: true }; });
