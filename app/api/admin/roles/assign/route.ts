import { z } from "zod";
import { route } from "@/lib/api";
import { changeRole, ROLE_KEYS } from "@/server/services/admin";

const schema = z.object({ userId: z.string().min(1, "Choose a person."), role: z.enum(ROLE_KEYS), action: z.enum(["add", "remove"]) });
export const POST = route({ need: "roles.manage", body: schema }, async ({ user, body }) => changeRole(user, body.userId, body.role, body.action === "add"));
