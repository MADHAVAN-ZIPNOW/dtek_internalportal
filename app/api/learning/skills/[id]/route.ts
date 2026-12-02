import { route } from "@/lib/api";
import { removeSkill } from "@/server/services/learning";

export const DELETE = route<unknown, { id: string }>({}, async ({ user, params }) => { await removeSkill(user, params.id); return { ok: true }; });
