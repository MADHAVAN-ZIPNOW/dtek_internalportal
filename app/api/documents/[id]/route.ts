import { route } from "@/lib/api";
import { deleteDocument, documentPatch, getDocument, updateDocument } from "@/server/services/documents";

type P = { id: string };
export const GET = route<unknown, P>({ need: "docs.view" }, async ({ user, params }) => getDocument(user, params.id));
export const PATCH = route<z_Patch, P>({ need: "content.manage", body: documentPatch }, async ({ user, params, body }) => updateDocument(user, params.id, body));
export const DELETE = route<unknown, P>({ need: "content.manage" }, async ({ user, params }) => { await deleteDocument(user, params.id); return { ok: true }; });
type z_Patch = import("zod").infer<typeof documentPatch>;
