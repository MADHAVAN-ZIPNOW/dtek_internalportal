import { route } from "@/lib/api";
import { publishVersion, versionInput } from "@/server/services/documents";

export const POST = route<import("zod").infer<typeof versionInput>, { id: string }>({ need: "content.manage", body: versionInput }, async ({ user, params, body }) => publishVersion(user, params.id, body));
