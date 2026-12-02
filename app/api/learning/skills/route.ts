import { route } from "@/lib/api";
import { mySkills, saveSkill, skillInput } from "@/server/services/learning";

export const GET = route({}, async ({ user }) => ({ items: await mySkills(user) }));
export const POST = route({ body: skillInput }, async ({ user, body }) => saveSkill(user, body));
