import { route } from "@/lib/api";
import { announcementPatch, deleteAnnouncement, updateAnnouncement } from "@/server/services/content";

type P = { id: string };
export const PATCH = route<import("zod").infer<typeof announcementPatch>, P>({ need: "content.manage", body: announcementPatch }, async ({ user, params, body }) => updateAnnouncement(user, params.id, body));
export const DELETE = route<unknown, P>({ need: "content.manage" }, async ({ user, params }) => { await deleteAnnouncement(user, params.id); return { ok: true }; });
